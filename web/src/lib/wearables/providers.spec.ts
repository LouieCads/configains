import { describe, expect, it } from 'vitest';
import {
	canConnect,
	describeMetric,
	findProvider,
	isReady,
	listedProviders,
	providedMetrics,
	providerListing,
	providers,
	sampleDevicesEnabled
} from './providers';

describe('provider list', () => {
	it('has unique ids that fit the database check', () => {
		const ids = providers.map((provider) => provider.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9_]{1,39}$/);
	});
	it('lists the five platforms the product asks for', () => {
		for (const id of ['garmin', 'fitbit', 'apple_health', 'samsung_health', 'mi_fitness'])
			expect(findProvider(id)?.status).toBe('planned');
	});
	it('gives every planned provider a reason a client can read', () => {
		for (const provider of providers)
			if (provider.status === 'planned') expect(provider.reason).toMatch(/^Not available yet\./);
	});
	it('never claims a phone-only platform connects over the web', () => {
		for (const id of ['apple_health', 'samsung_health', 'mi_fitness'])
			expect(findProvider(id)?.access).toBe('companion_app');
	});
});

describe('sample mode', () => {
	it('is on in development and only on request when deployed', () => {
		expect(sampleDevicesEnabled(true, undefined)).toBe(true);
		expect(sampleDevicesEnabled(false, undefined)).toBe(false);
		expect(sampleDevicesEnabled(false, 'false')).toBe(false);
		expect(sampleDevicesEnabled(false, 'true')).toBe(true);
	});
	it('hides sample devices unless it is on', () => {
		expect(listedProviders(false).some((provider) => provider.access === 'sample')).toBe(false);
		expect(listedProviders(true).some((provider) => provider.id === 'demo_watch')).toBe(true);
		expect(listedProviders(false).some((provider) => provider.id === 'garmin')).toBe(true);
	});
	it('only lets a client connect a ready provider, and a sample one only in sample mode', () => {
		expect(canConnect(findProvider('demo_watch'), true)).toBe(true);
		expect(canConnect(findProvider('demo_watch'), false)).toBe(false);
		expect(canConnect(findProvider('garmin'), true)).toBe(false);
		expect(canConnect(undefined, true)).toBe(false);
	});
});

describe('providedMetrics', () => {
	it('turns the figures a provider reports into the permissions it can honour', () => {
		const band = findProvider('demo_band');
		const watch = findProvider('demo_watch');
		if (!isReady(band) || !isReady(watch)) throw new Error('expected ready providers');
		expect(providedMetrics(band)).toEqual(['steps', 'sleep']);
		expect(providedMetrics(watch)).toEqual(['steps', 'sleep', 'heart_rate']);
	});
});

describe('providerListing', () => {
	it('tells the client what each provider can do, and keeps developer notes out', () => {
		const listing = providerListing(true);
		const band = listing.find((item) => item.id === 'demo_band')!;
		expect(band).toMatchObject({
			connectable: true,
			reason: null,
			metrics: ['steps', 'sleep'],
			fields: ['steps', 'sleep_minutes'],
			sample: true
		});
		const garmin = listing.find((item) => item.id === 'garmin')!;
		expect(garmin).toMatchObject({ connectable: false, metrics: [], fields: [], sample: false });
		expect(garmin.reason).toMatch(/approved partner/);
		for (const item of listing) expect(item).not.toHaveProperty('integrationNotes');
	});
	it('marks nothing connectable when sample mode is off and no real adapter exists', () => {
		expect(providerListing(false).some((item) => item.connectable)).toBe(false);
	});
});

describe('describeMetric', () => {
	it('says whether sleep includes a score', () => {
		expect(describeMetric('sleep', ['sleep_minutes'])).toBe('Sleep duration');
		expect(describeMetric('sleep', ['sleep_minutes', 'sleep_score'])).toBe(
			'Sleep duration and sleep score'
		);
		expect(describeMetric('steps', [])).toBe('Daily step count');
	});
});
