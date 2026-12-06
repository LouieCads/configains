// Turns whatever a provider reports into `DailyMetrics`, and drops what must not be stored.
// Adapters map their own field names; this is the one place that decides what a valid figure is.
import {
	dayFields,
	fieldMetric,
	type DailyMetrics,
	type DayField,
	type WearableMetric
} from './types';

/** The widest believable range for each figure. Matches the database checks. */
export const fieldLimits: Record<DayField, { min: number; max: number }> = {
	steps: { min: 0, max: 200_000 },
	sleep_minutes: { min: 1, max: 1440 },
	sleep_score: { min: 0, max: 100 },
	avg_heart_rate: { min: 30, max: 250 }
};

export type RawDay = { date: unknown } & Partial<Record<DayField, unknown>>;

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-31). */
export function isValidDate(value: unknown): value is string {
	if (typeof value !== 'string' || !isoDate.test(value)) return false;
	const parsed = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** A whole number inside the field's range, or null. Out-of-range readings are sensor errors, not data. */
export function cleanFigure(field: DayField, value: unknown): number | null {
	if (value === null || value === undefined || value === '') return null;
	const number = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(number)) return null;
	const rounded = Math.round(number);
	const { min, max } = fieldLimits[field];
	return rounded >= min && rounded <= max ? rounded : null;
}

/**
 * Validates one day. A bad figure becomes null rather than failing the whole day, and a day with
 * nothing left (or a bad date) is dropped, so one odd reading never blocks a sync.
 */
export function normalizeDay(raw: RawDay): DailyMetrics | null {
	if (!isValidDate(raw.date)) return null;
	const day: DailyMetrics = {
		date: raw.date,
		steps: cleanFigure('steps', raw.steps),
		sleep_minutes: cleanFigure('sleep_minutes', raw.sleep_minutes),
		sleep_score: cleanFigure('sleep_score', raw.sleep_score),
		avg_heart_rate: cleanFigure('avg_heart_rate', raw.avg_heart_rate)
	};
	return hasData(day) ? day : null;
}

export function hasData(day: DailyMetrics) {
	return dayFields.some((field) => day[field] !== null);
}

/**
 * Keeps only the figures the provider reports and the client agreed to share. Returns null when
 * nothing is left to store.
 */
export function restrictDay(
	day: DailyMetrics,
	allowed: { provides: readonly DayField[]; permissions: readonly WearableMetric[] }
): DailyMetrics | null {
	const kept: DailyMetrics = { ...day };
	for (const field of dayFields) {
		if (!allowed.provides.includes(field) || !allowed.permissions.includes(fieldMetric[field]))
			kept[field] = null;
	}
	return hasData(kept) ? kept : null;
}
