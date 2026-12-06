// Every wearable platform Configains knows about, and what each can do today.
//
// A provider is either `ready` (an adapter exists, so a client can connect) or `planned` (listed so
// the client sees why it is not available yet). Not every platform has a web API: some keep health
// data on the phone and can only reach us through a companion app. Adding a provider means adding
// an entry here and an adapter in `$lib/server/wearables/adapters`, nothing else.
import { dayFields, fieldMetric, type DayField, type WearableMetric } from './types';

type Base = {
	id: string;
	name: string;
	/** How data would reach Configains. */
	access: 'cloud_api' | 'companion_app' | 'sample';
	/** For developers: what a real integration needs. Not shown to clients. */
	integrationNotes: string;
};

export type ReadyProvider = Base & {
	status: 'ready';
	/** Sample devices make up data. They are hidden unless sample mode is on. */
	sample: boolean;
	/** The figures this provider reports. Anything else is left empty, never guessed. */
	provides: readonly DayField[];
};

export type PlannedProvider = Base & {
	status: 'planned';
	/** Shown to the client, in plain words. */
	reason: string;
};

export type ProviderDescriptor = ReadyProvider | PlannedProvider;

export const providers: readonly ProviderDescriptor[] = [
	{
		id: 'demo_watch',
		name: 'Demo watch',
		access: 'sample',
		status: 'ready',
		sample: true,
		provides: dayFields,
		integrationNotes:
			'Generates repeatable sample data for every metric. For development and demos only.'
	},
	{
		id: 'demo_band',
		name: 'Demo band',
		access: 'sample',
		status: 'ready',
		sample: true,
		provides: ['steps', 'sleep_minutes'],
		integrationNotes:
			'Sample data for a basic band: steps and sleep time, no sleep score and no heart rate. It also reports in a different raw shape, so it exercises normalisation and missing metrics.'
	},
	{
		id: 'fitbit',
		name: 'Fitbit',
		access: 'cloud_api',
		status: 'planned',
		reason: 'Not available yet. Configains is not set up for Fitbit.',
		integrationNotes:
			'OAuth 2.0 with refresh tokens, polled or via subscription notifications. Daily steps and sleep are available. Average heart rate is not a daily summary field (resting rate is; intraday needs extra approval). Confirm the current state of the Fitbit Web API and the Google Health API migration before building.'
	},
	{
		id: 'garmin',
		name: 'Garmin',
		access: 'cloud_api',
		status: 'planned',
		reason: 'Not available yet. Garmin only works with approved partner apps.',
		integrationNotes:
			'Garmin Health API: requires an approved Garmin developer program account, OAuth, and data is pushed to a webhook rather than polled. Needs a public webhook endpoint and per-user token storage.'
	},
	{
		id: 'apple_health',
		name: 'Apple Health',
		access: 'companion_app',
		status: 'planned',
		reason: 'Not available yet. Needs an iPhone app. Apple Health has no web access.',
		integrationNotes:
			'HealthKit is on-device only. Needs an iOS companion app that reads HealthKit with the user’s permission and pushes daily summaries to an authenticated ingest endpoint (not built yet).'
	},
	{
		id: 'samsung_health',
		name: 'Samsung Health',
		access: 'companion_app',
		status: 'planned',
		reason: 'Not available yet. Needs an Android app. Samsung Health has no web access.',
		integrationNotes:
			'No web API. Needs an Android companion app reading Samsung Health or Health Connect on the device, then pushing daily summaries to an ingest endpoint (not built yet).'
	},
	{
		id: 'mi_fitness',
		name: 'Mi Fitness',
		access: 'companion_app',
		status: 'planned',
		reason: 'Not available yet. Mi Fitness has no public web access.',
		integrationNotes:
			'No public cloud API known. The realistic route is an Android companion app reading Health Connect, if the current Mi Fitness release writes to it. Verify before committing to this.'
	}
];

export function findProvider(id: string): ProviderDescriptor | undefined {
	return providers.find((provider) => provider.id === id);
}

export function isReady(provider: ProviderDescriptor | undefined): provider is ReadyProvider {
	return provider?.status === 'ready';
}

/**
 * Sample devices are on while developing, and in a deployed site only when `WEARABLES_SAMPLE=true`
 * (a staging or demo site). A real client's charts should never fill with made-up data by accident.
 */
export function sampleDevicesEnabled(dev: boolean, flag: string | undefined): boolean {
	return dev || flag === 'true';
}

/** The providers a client sees: real ones always, sample ones only in sample mode. */
export function listedProviders(sample: boolean): ProviderDescriptor[] {
	return providers.filter((provider) => sample || provider.access !== 'sample');
}

/** Can a client connect this provider right now? */
export function canConnect(provider: ProviderDescriptor | undefined, sample: boolean) {
	return isReady(provider) && (sample || !provider.sample);
}

/** The permissions a provider can honour: the metrics behind the figures it reports. */
export function providedMetrics(provider: ReadyProvider): WearableMetric[] {
	const metrics = new Set(provider.provides.map((field) => fieldMetric[field]));
	return [...metrics];
}

/** What the client's screens need to know about a provider. Developer notes stay on the server. */
export type ProviderListing = {
	id: string;
	name: string;
	access: ProviderDescriptor['access'];
	connectable: boolean;
	/** Why it cannot be connected yet, in plain words. Null when it can. */
	reason: string | null;
	/** Permissions this provider can honour. Empty when it cannot be connected. */
	metrics: WearableMetric[];
	/** The figures it reports, so each permission can say exactly what it covers. */
	fields: DayField[];
	sample: boolean;
};

export function providerListing(sample: boolean): ProviderListing[] {
	return listedProviders(sample).map((provider) => {
		const connectable = canConnect(provider, sample);
		return {
			id: provider.id,
			name: provider.name,
			access: provider.access,
			connectable,
			reason: provider.status === 'planned' ? provider.reason : null,
			metrics: isReady(provider) ? providedMetrics(provider) : [],
			fields: isReady(provider) ? [...provider.provides] : [],
			sample: isReady(provider) && provider.sample
		};
	});
}

/** What sharing a metric covers for a provider, in words: "Sleep duration and score". */
export function describeMetric(metric: WearableMetric, fields: readonly DayField[]): string {
	if (metric === 'steps') return 'Daily step count';
	if (metric === 'heart_rate') return 'Average heart rate for the day';
	return fields.includes('sleep_score') ? 'Sleep duration and sleep score' : 'Sleep duration';
}
