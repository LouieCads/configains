// Turns normalised days into the figures the dashboard shows: averages for a day, a week or a month,
// how they compare with the period before, and which way they are heading. Pure functions of the
// days and a date, so they run the same on the server and in the browser.
import { shiftDays, weekStart } from '$lib/coaching/progress';
import { hasData } from './normalize';
import type { DailyMetrics } from './types';

export type Granularity = 'day' | 'week' | 'month';

/** The four averaged figures. `null` means no day in the period reported it. */
export type Figures = {
	steps: number | null;
	sleepMinutes: number | null;
	sleepScore: number | null;
	heartRate: number | null;
};
export type FigureKey = keyof Figures;
export const figureKeys: readonly FigureKey[] = [
	'steps',
	'sleepMinutes',
	'sleepScore',
	'heartRate'
];

export type Bucket = Figures & {
	/** First day of the period (a Monday for weeks, the 1st for months). */
	start: string;
	end: string;
	/** Days in the period that have any data. */
	daysWithData: number;
	/** The period that contains today, so it is not finished. */
	current: boolean;
};

export const emptyFigures: Figures = {
	steps: null,
	sleepMinutes: null,
	sleepScore: null,
	heartRate: null
};

function monthStart(iso: string, monthsBack: number) {
	const year = Number(iso.slice(0, 4));
	const month = Number(iso.slice(5, 7)) - 1;
	return new Date(Date.UTC(year, month - monthsBack, 1)).toISOString().slice(0, 10);
}

function monthEnd(start: string) {
	const year = Number(start.slice(0, 4));
	const month = Number(start.slice(5, 7)) - 1;
	return new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
}

/** The first day of each of the last `count` periods, oldest first, ending with the one holding today. */
function periodStarts(today: string, granularity: Granularity, count: number) {
	return Array.from({ length: count }, (_, index) => {
		const back = count - 1 - index;
		if (granularity === 'day') return shiftDays(today, -back);
		if (granularity === 'week') return weekStart(shiftDays(today, -7 * back));
		return monthStart(today, back);
	});
}

function periodEnd(start: string, granularity: Granularity) {
	if (granularity === 'day') return start;
	return granularity === 'week' ? shiftDays(start, 6) : monthEnd(start);
}

function average(values: (number | null)[]): number | null {
	const present = values.filter((value): value is number => value !== null);
	if (present.length === 0) return null;
	return Math.round(present.reduce((sum, value) => sum + value, 0) / present.length);
}

/** Averages over a set of days. Each figure is averaged over the days that reported it. */
function figuresOf(days: DailyMetrics[], skipStepsOn?: string): Figures {
	return {
		steps: average(days.filter((day) => day.date !== skipStepsOn).map((day) => day.steps)),
		sleepMinutes: average(days.map((day) => day.sleep_minutes)),
		sleepScore: average(days.map((day) => day.sleep_score)),
		heartRate: average(days.map((day) => day.avg_heart_rate))
	};
}

/**
 * The last `count` days, weeks or months, oldest first. Each holds the average of every figure over
 * the days that have it. Today's step count is still growing, so it is left out of week and month
 * averages rather than dragging them down every morning.
 */
export function buckets(
	days: DailyMetrics[],
	granularity: Granularity,
	today: string,
	count: number
): Bucket[] {
	return periodStarts(today, granularity, count).map((start) => {
		const end = periodEnd(start, granularity);
		const inPeriod = days.filter(
			(day) => day.date >= start && day.date <= end && day.date <= today
		);
		return {
			...figuresOf(inPeriod, granularity === 'day' ? undefined : today),
			start,
			end,
			daysWithData: inPeriod.filter(hasData).length,
			current: start <= today && today <= end
		};
	});
}

/** Current minus previous for each figure; null where either is missing. */
export function changes(current: Figures, previous: Figures): Figures {
	const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
	return {
		steps: diff(current.steps, previous.steps),
		sleepMinutes: diff(current.sleepMinutes, previous.sleepMinutes),
		sleepScore: diff(current.sleepScore, previous.sleepScore),
		heartRate: diff(current.heartRate, previous.heartRate)
	};
}

/** The newest date that has any data, or null. */
export function latestDate(days: DailyMetrics[]): string | null {
	let latest: string | null = null;
	for (const day of days)
		if (hasData(day) && (latest === null || day.date > latest)) latest = day.date;
	return latest;
}

export type DayDetail = {
	date: string;
	figures: Figures;
	/** Average of the seven days before, for comparison. */
	baseline: Figures;
	baselineDays: number;
};

/** One day's figures against the average of the seven days before it. */
export function dayDetail(days: DailyMetrics[], date: string): DayDetail {
	const day = days.find((entry) => entry.date === date);
	const before = days.filter((entry) => entry.date >= shiftDays(date, -7) && entry.date < date);
	return {
		date,
		figures: day
			? {
					steps: day.steps,
					sleepMinutes: day.sleep_minutes,
					sleepScore: day.sleep_score,
					heartRate: day.avg_heart_rate
				}
			: emptyFigures,
		baseline: figuresOf(before),
		baselineDays: before.filter(hasData).length
	};
}

/** Averages over a whole run of buckets, e.g. the 8-week average. */
export function overallAverage(series: Bucket[]): Figures {
	return {
		steps: average(series.map((bucket) => bucket.steps)),
		sleepMinutes: average(series.map((bucket) => bucket.sleepMinutes)),
		sleepScore: average(series.map((bucket) => bucket.sleepScore)),
		heartRate: average(series.map((bucket) => bucket.heartRate))
	};
}

export type TrendDirection = 'up' | 'down' | 'steady';

/**
 * Which way a series is heading, from a straight line fitted through the values that exist (gaps
 * are respected). "Steady" means the line moves by less than `threshold` of the average over the
 * whole series. Needs three values; returns null with fewer, since two points are not a trend.
 */
export function trendDirection(values: (number | null)[], threshold = 0.05): TrendDirection | null {
	const points = values
		.map((value, index) => ({ x: index, y: value }))
		.filter((point): point is { x: number; y: number } => point.y !== null);
	if (points.length < 3) return null;
	const meanX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
	const meanY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
	if (meanY <= 0) return null;
	let covariance = 0;
	let variance = 0;
	for (const p of points) {
		covariance += (p.x - meanX) * (p.y - meanY);
		variance += (p.x - meanX) ** 2;
	}
	const slope = variance === 0 ? 0 : covariance / variance;
	const span = points[points.length - 1].x - points[0].x;
	const relative = (slope * span) / meanY;
	if (Math.abs(relative) < threshold) return 'steady';
	return relative > 0 ? 'up' : 'down';
}

/**
 * The period to put in the headline figures, and the one before it to compare with. Normally the
 * current one; early on a Monday, when nothing has arrived yet, it is the last period that has data.
 */
export function headlinePair(
	series: Bucket[]
): { current: Bucket; previous: Bucket | null } | null {
	for (let index = series.length - 1; index >= 0; index--)
		if (series[index].daysWithData > 0)
			return { current: series[index], previous: series[index - 1] ?? null };
	return null;
}
