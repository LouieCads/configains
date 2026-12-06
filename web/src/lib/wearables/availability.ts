// Why a figure is missing, so the dashboard can say something useful instead of showing an empty chart.
import { findProvider, isReady } from './providers';
import {
	dayFields,
	fieldMetric,
	metricLabels,
	type DailyMetrics,
	type WearableMetric
} from './types';

export type Availability =
	| { status: 'ok' }
	/** Nothing is connected. */
	| { status: 'no_device' }
	/** The connected devices do not report this metric at all. */
	| { status: 'not_provided'; providers: string[] }
	/** A connected device could report it, but the client chose not to share it. */
	| { status: 'not_shared' }
	/** A device could report it and may; nothing has arrived yet. */
	| { status: 'waiting' };

type ConnectionInfo = { provider: string; permissions: readonly WearableMetric[] };

export function metricAvailability(
	metric: WearableMetric,
	input: { connections: ConnectionInfo[]; days: DailyMetrics[] }
): Availability {
	const fields = dayFields.filter((field) => fieldMetric[field] === metric);
	if (input.days.some((day) => fields.some((field) => day[field] !== null)))
		return { status: 'ok' };
	if (input.connections.length === 0) return { status: 'no_device' };

	const capable = input.connections.filter((connection) => {
		const provider = findProvider(connection.provider);
		return isReady(provider) && provider.provides.some((field) => fieldMetric[field] === metric);
	});
	if (capable.length === 0)
		return {
			status: 'not_provided',
			providers: input.connections.map((c) => findProvider(c.provider)?.name ?? c.provider)
		};
	if (capable.every((connection) => !connection.permissions.includes(metric)))
		return { status: 'not_shared' };
	return { status: 'waiting' };
}

/**
 * A sentence saying why a metric has nothing to show. Null when it has data. The client is told
 * what to do about it; the coach just gets the fact.
 */
export function availabilityMessage(
	metric: WearableMetric,
	availability: Availability,
	audience: 'client' | 'coach' = 'client'
): string | null {
	const name = metricLabels[metric].toLowerCase();
	const coach = audience === 'coach';
	switch (availability.status) {
		case 'ok':
			return null;
		case 'no_device':
			return coach ? 'No device connected.' : `Connect a device to see your ${name} here.`;
		case 'not_provided': {
			const list = availability.providers.join(' and ');
			return `${list} ${availability.providers.length === 1 ? "doesn't" : "don't"} report ${name}.`;
		}
		case 'not_shared':
			return coach
				? `The client is not sharing ${name}.`
				: `You are not sharing ${name}. Turn it on under Manage devices.`;
		case 'waiting':
			return `No ${name} readings yet.`;
	}
}
