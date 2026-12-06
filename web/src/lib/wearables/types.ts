// The one shape every wearable provider is reduced to. Providers differ in what they report and how
// they name it; everything after the adapter (storage, charts, targets) only knows these fields.

/** What a client agrees to share. Sleep covers both the duration and the score. */
export const wearableMetrics = ['steps', 'sleep', 'heart_rate'] as const;
export type WearableMetric = (typeof wearableMetrics)[number];

export const metricLabels: Record<WearableMetric, string> = {
	steps: 'Steps',
	sleep: 'Sleep',
	heart_rate: 'Heart rate'
};

/** The individual figures stored for each day. */
export const dayFields = ['steps', 'sleep_minutes', 'sleep_score', 'avg_heart_rate'] as const;
export type DayField = (typeof dayFields)[number];

/** Which permission covers each stored figure. */
export const fieldMetric: Record<DayField, WearableMetric> = {
	steps: 'steps',
	sleep_minutes: 'sleep',
	sleep_score: 'sleep',
	avg_heart_rate: 'heart_rate'
};

export const fieldLabels: Record<DayField, string> = {
	steps: 'Steps',
	sleep_minutes: 'Sleep duration',
	sleep_score: 'Sleep score',
	avg_heart_rate: 'Average heart rate'
};

/**
 * One day of normalised data. A figure is `null` when it is not available: the provider does not
 * report it, the client did not share it, or the device was not worn. Never 0 for "unknown".
 *
 * Sleep belongs to the day the client woke up, so last night's sleep shows on this morning's date.
 */
export type DailyMetrics = {
	/** YYYY-MM-DD, in the client's local calendar. */
	date: string;
	steps: number | null;
	sleep_minutes: number | null;
	/** 0 to 100. Only some providers calculate one. */
	sleep_score: number | null;
	avg_heart_rate: number | null;
};

/** A day as stored: one row per client, provider and date. */
export type WearableDayRow = DailyMetrics & { source: string; synced_at: string };

/** A client's link to one provider, as the app sees it. */
export type WearableConnection = {
	id: string;
	provider: string;
	status: 'connected' | 'error';
	permissions: WearableMetric[];
	connected_at: string;
	last_synced_at: string | null;
	last_attempt_at: string | null;
	last_error: string | null;
};

export function isMetric(value: unknown): value is WearableMetric {
	return typeof value === 'string' && (wearableMetrics as readonly string[]).includes(value);
}

/** Only known metrics, each once, in a fixed order. */
export function cleanPermissions(values: unknown): WearableMetric[] {
	const given = Array.isArray(values) ? values : [];
	return wearableMetrics.filter((metric) => given.includes(metric));
}
