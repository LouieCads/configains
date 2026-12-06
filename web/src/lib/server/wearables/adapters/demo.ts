// Sample devices. They make up data (see `$lib/wearables/mock.ts`), so everything downstream of an
// adapter can be built and tested with no physical device.
import { mockRange } from '$lib/wearables/mock';
import type { RawDay } from '$lib/wearables/normalize';
import type { DailyMetrics } from '$lib/wearables/types';
import type { WearableAdapter } from './types';

/** A watch that reports every figure, already in the common shape. */
export const demoWatch: WearableAdapter = {
	id: 'demo_watch',
	backfillDays: 90,
	fetchDays: async ({ clientId, from, to, now }) =>
		mockRange(`${clientId}|demo_watch`, from, to, now)
};

/** The raw shape the sample band reports: its own names and units, and nothing else. */
export type BandReading = { day: string; stepCount: number | null; sleepSeconds: number | null };

export function toBandReading(day: DailyMetrics): BandReading {
	return {
		day: day.date,
		stepCount: day.steps,
		sleepSeconds: day.sleep_minutes === null ? null : day.sleep_minutes * 60
	};
}

/** Maps the band's names and units onto the common shape. */
export function fromBandReading(reading: BandReading): RawDay {
	return {
		date: reading.day,
		steps: reading.stepCount,
		sleep_minutes: reading.sleepSeconds === null ? null : Math.round(reading.sleepSeconds / 60)
	};
}

/** A basic band: steps and sleep time only, in seconds, under its own field names. */
export const demoBand: WearableAdapter = {
	id: 'demo_band',
	backfillDays: 60,
	fetchDays: async ({ clientId, from, to, now }) =>
		mockRange(`${clientId}|demo_band`, from, to, now).map(toBandReading).map(fromBandReading)
};
