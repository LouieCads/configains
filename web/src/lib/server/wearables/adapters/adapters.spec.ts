import { describe, expect, it } from 'vitest';
import { normalizeDay } from '$lib/wearables/normalize';
import { providers } from '$lib/wearables/providers';
import { demoBand, demoWatch, fromBandReading, toBandReading } from './demo';
import { adapterFor, adapterIds } from './index';

describe('adapter registry', () => {
	it('has exactly one adapter for every ready provider and none for the rest', () => {
		const ready = providers.filter((provider) => provider.status === 'ready').map((p) => p.id);
		expect([...adapterIds].sort()).toEqual([...ready].sort());
		expect(adapterFor('garmin')).toBeUndefined();
	});
});

const request = {
	clientId: '20000000-0000-0000-0000-000000000001',
	from: '2026-11-01',
	to: '2026-11-20',
	now: new Date('2026-11-10T15:00:00Z')
};

describe('sample adapters', () => {
	it('return days inside the request and never in the future', async () => {
		for (const adapter of [demoWatch, demoBand]) {
			const days = await adapter.fetchDays(request);
			expect(days.length).toBeGreaterThan(5);
			for (const day of days) {
				expect(String(day.date) >= request.from).toBe(true);
				expect(String(day.date) <= '2026-11-10').toBe(true);
			}
		}
	});

	it('give different clients different data', async () => {
		const other = await demoWatch.fetchDays({
			...request,
			clientId: '20000000-0000-0000-0000-000000000002'
		});
		expect(other).not.toEqual(await demoWatch.fetchDays(request));
	});

	it('produce days that normalise cleanly', async () => {
		for (const adapter of [demoWatch, demoBand])
			for (const day of await adapter.fetchDays(request)) expect(normalizeDay(day)).not.toBeNull();
	});

	it('report a band in its own shape: steps and sleep only, no heart rate or score', async () => {
		const days = await demoBand.fetchDays(request);
		for (const day of days) {
			expect(day.avg_heart_rate).toBeUndefined();
			expect(day.sleep_score).toBeUndefined();
		}
		expect(days.some((day) => typeof day.sleep_minutes === 'number')).toBe(true);
	});
});

describe('band reading', () => {
	it('converts seconds to minutes and its own names to the common ones', () => {
		const reading = { day: '2026-11-10', stepCount: 8000, sleepSeconds: 27_000 };
		expect(fromBandReading(reading)).toEqual({
			date: '2026-11-10',
			steps: 8000,
			sleep_minutes: 450
		});
	});
	it('passes missing figures through as null', () => {
		expect(fromBandReading({ day: '2026-11-10', stepCount: null, sleepSeconds: null })).toEqual({
			date: '2026-11-10',
			steps: null,
			sleep_minutes: null
		});
	});
	it('round-trips from the common shape', () => {
		const day = {
			date: '2026-11-10',
			steps: 5000,
			sleep_minutes: 400,
			sleep_score: 80,
			avg_heart_rate: 60
		};
		expect(toBandReading(day)).toEqual({
			day: '2026-11-10',
			stepCount: 5000,
			sleepSeconds: 24_000
		});
	});
});
