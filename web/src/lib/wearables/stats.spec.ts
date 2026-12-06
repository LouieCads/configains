import { describe, expect, it } from 'vitest';
import {
	buckets,
	changes,
	dayDetail,
	headlinePair,
	latestDate,
	overallAverage,
	trendDirection
} from './stats';
import type { DailyMetrics } from './types';

const day = (date: string, over: Partial<DailyMetrics> = {}): DailyMetrics => ({
	date,
	steps: null,
	sleep_minutes: null,
	sleep_score: null,
	avg_heart_rate: null,
	...over
});

// 2026-11-12 is a Thursday, so its week starts on Monday 2026-11-09.
const today = '2026-11-12';

describe('buckets', () => {
	it('builds the last N days ending today, oldest first', () => {
		const series = buckets([day('2026-11-11', { steps: 5000 })], 'day', today, 3);
		expect(series.map((bucket) => bucket.start)).toEqual([
			'2026-11-10',
			'2026-11-11',
			'2026-11-12'
		]);
		expect(series[1].steps).toBe(5000);
		expect(series[0].steps).toBeNull();
		expect(series[2].current).toBe(true);
	});

	it('averages a week over the days that have data, Monday to Sunday', () => {
		const days = [
			day('2026-11-08', { steps: 99999 }), // Sunday of the week before
			day('2026-11-09', { steps: 6000, sleep_minutes: 400 }),
			day('2026-11-10', { steps: 10000 }),
			day('2026-11-11', { sleep_minutes: 460 })
		];
		const [previous, current] = buckets(days, 'week', today, 2);
		expect(previous.start).toBe('2026-11-02');
		expect(previous.steps).toBe(99999);
		expect(current.start).toBe('2026-11-09');
		expect(current.end).toBe('2026-11-15');
		expect(current.steps).toBe(8000);
		expect(current.sleepMinutes).toBe(430);
		expect(current.daysWithData).toBe(3);
		expect(current.current).toBe(true);
	});

	it("leaves today's unfinished step count out of week and month averages", () => {
		const days = [day('2026-11-10', { steps: 10000 }), day('2026-11-12', { steps: 500 })];
		expect(buckets(days, 'week', today, 1)[0].steps).toBe(10000);
		expect(buckets(days, 'month', today, 1)[0].steps).toBe(10000);
		// A single day is still shown as it is.
		expect(buckets(days, 'day', today, 1)[0].steps).toBe(500);
	});

	it("still uses today's sleep and heart rate, which are complete", () => {
		const days = [day('2026-11-12', { sleep_minutes: 450, avg_heart_rate: 66 })];
		const [week] = buckets(days, 'week', today, 1);
		expect(week.sleepMinutes).toBe(450);
		expect(week.heartRate).toBe(66);
	});

	it('uses calendar months, including across a year end and a short February', () => {
		const series = buckets([], 'month', '2027-02-10', 3);
		expect(series.map((bucket) => [bucket.start, bucket.end])).toEqual([
			['2026-12-01', '2026-12-31'],
			['2027-01-01', '2027-01-31'],
			['2027-02-01', '2027-02-28']
		]);
	});

	it('ignores days after today and days outside the period', () => {
		const days = [day('2026-11-13', { steps: 77777 }), day('2026-10-31', { steps: 1000 })];
		const [month] = buckets(days, 'month', today, 1);
		expect(month.steps).toBeNull();
		expect(month.daysWithData).toBe(0);
	});

	it('leaves a figure null when no day reported it', () => {
		const [week] = buckets([day('2026-11-10', { steps: 8000 })], 'week', today, 1);
		expect(week.heartRate).toBeNull();
		expect(week.sleepScore).toBeNull();
	});
});

describe('changes', () => {
	it('subtracts figure by figure and gives null when either side is missing', () => {
		const result = changes(
			{ steps: 9000, sleepMinutes: 400, sleepScore: null, heartRate: 60 },
			{ steps: 8000, sleepMinutes: 430, sleepScore: 80, heartRate: null }
		);
		expect(result).toEqual({ steps: 1000, sleepMinutes: -30, sleepScore: null, heartRate: null });
	});
});

describe('latestDate', () => {
	it('is the newest date with data, ignoring empty days', () => {
		expect(latestDate([day('2026-11-10', { steps: 1 }), day('2026-11-12')])).toBe('2026-11-10');
		expect(latestDate([])).toBeNull();
	});
});

describe('dayDetail', () => {
	it('compares a day with the seven days before it', () => {
		const days = [
			day('2026-11-02', { steps: 50000 }), // eight days before: outside the window
			day('2026-11-05', { steps: 6000 }),
			day('2026-11-08', { steps: 8000 }),
			day('2026-11-12', { steps: 9000, avg_heart_rate: 64 })
		];
		const detail = dayDetail(days, '2026-11-12');
		expect(detail.figures).toEqual({
			steps: 9000,
			sleepMinutes: null,
			sleepScore: null,
			heartRate: 64
		});
		expect(detail.baseline.steps).toBe(7000);
		expect(detail.baselineDays).toBe(2);
	});

	it('returns empty figures for a date with no data', () => {
		const detail = dayDetail([], '2026-11-12');
		expect(detail.figures.steps).toBeNull();
		expect(detail.baselineDays).toBe(0);
	});
});

describe('overallAverage', () => {
	it('averages the period averages that exist', () => {
		const series = buckets(
			[day('2026-11-02', { steps: 6000 }), day('2026-11-10', { steps: 10000 })],
			'week',
			today,
			2
		);
		expect(overallAverage(series).steps).toBe(8000);
		expect(overallAverage(series).heartRate).toBeNull();
	});
});

describe('trendDirection', () => {
	it('reads a rising, falling and flat series', () => {
		expect(trendDirection([6000, 6500, 7000, 7600, 8200])).toBe('up');
		expect(trendDirection([8200, 7600, 7000, 6500, 6000])).toBe('down');
		expect(trendDirection([8000, 8100, 7950, 8050, 8000])).toBe('steady');
	});
	it('needs three values and skips gaps', () => {
		expect(trendDirection([6000, 9000])).toBeNull();
		expect(trendDirection([null, 6000, null, 9000, null])).toBeNull();
		expect(trendDirection([6000, null, 7000, null, 9000])).toBe('up');
		expect(trendDirection([])).toBeNull();
	});
	it('respects the threshold', () => {
		expect(trendDirection([100, 102, 104], 0.05)).toBe('steady');
		expect(trendDirection([100, 102, 104], 0.01)).toBe('up');
	});
});

describe('headlinePair', () => {
	it('is the current period and the one before it', () => {
		const series = buckets(
			[day('2026-11-04', { steps: 6000 }), day('2026-11-10', { steps: 9000 })],
			'week',
			today,
			3
		);
		const pair = headlinePair(series)!;
		expect(pair.current.start).toBe('2026-11-09');
		expect(pair.previous?.start).toBe('2026-11-02');
	});

	it('falls back to the last period with data when the current one is empty', () => {
		const series = buckets([day('2026-11-04', { steps: 6000 })], 'week', today, 3);
		const pair = headlinePair(series)!;
		expect(pair.current.start).toBe('2026-11-02');
		expect(pair.previous?.start).toBe('2026-10-26');
	});

	it('has no previous period when the data starts in the first one, and nothing for no data', () => {
		const series = buckets([day('2026-10-28', { steps: 6000 })], 'week', today, 3);
		expect(headlinePair(series)!.previous).toBeNull();
		expect(headlinePair(buckets([], 'week', today, 3))).toBeNull();
	});
});
