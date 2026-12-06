// Pulls new readings from a client's connected devices into the database. Pure orchestration: the
// adapter fetches, `normalizeDay` validates, the client's permissions filter, then one upsert.
import type { SupabaseClient } from '@supabase/supabase-js';
import { shiftDays } from '$lib/coaching/progress';
import { normalizeDay, restrictDay } from '$lib/wearables/normalize';
import { canConnect, findProvider, isReady } from '$lib/wearables/providers';
import { syncDue } from '$lib/wearables/schedule';
import type { WearableConnection } from '$lib/wearables/types';
import { adapterFor } from './adapters';

/** How far back the app reads, and so how far back a sync ever needs to look. */
export const historyDays = 180;
// A device often uploads a day late, so each sync re-reads the last couple of days.
const overlapDays = 2;
const batchSize = 200;

export type SyncOutcome = {
	connectionId: string;
	provider: string;
	status: 'synced' | 'skipped' | 'failed';
	/** Days stored, for a successful sync. */
	days?: number;
	message?: string;
};

const dateOf = (iso: string) => iso.slice(0, 10);

/** The dates to ask the provider for: everything since the last good sync, or the starting backfill. */
export function syncWindow(
	connection: Pick<WearableConnection, 'last_synced_at'>,
	backfillDays: number,
	now: Date
) {
	const today = dateOf(now.toISOString());
	const earliest = shiftDays(today, -historyDays);
	const wanted = connection.last_synced_at
		? shiftDays(dateOf(connection.last_synced_at), -overlapDays)
		: shiftDays(today, -backfillDays);
	return { from: wanted < earliest ? earliest : wanted, to: today };
}

type SyncOptions = {
	now?: Date;
	/** The client pressed "Sync now": allowed sooner than an automatic sync. */
	manual?: boolean;
	/** Whether sample devices are switched on. Their data is never made up when they are off. */
	sample: boolean;
};

async function recordAttempt(
	supabase: SupabaseClient,
	clientId: string,
	connection: WearableConnection,
	patch: Record<string, unknown>
) {
	const { error } = await supabase
		.from('wearable_connections')
		.update(patch)
		.eq('id', connection.id)
		.eq('client_id', clientId);
	if (error) console.error('Wearable connection status could not be saved', error);
}

/** Syncs one connection. Never throws for a provider problem: the outcome says what happened. */
export async function syncConnection(
	supabase: SupabaseClient,
	clientId: string,
	connection: WearableConnection,
	options: SyncOptions
): Promise<SyncOutcome> {
	const now = options.now ?? new Date();
	const base = { connectionId: connection.id, provider: connection.provider };
	const provider = findProvider(connection.provider);
	const adapter = adapterFor(connection.provider);

	if (!isReady(provider) || !adapter || !canConnect(provider, options.sample)) {
		const message = "This device can't sync any more. Disconnect it.";
		await recordAttempt(supabase, clientId, connection, {
			status: 'error',
			last_error: message,
			last_attempt_at: now.toISOString()
		});
		return { ...base, status: 'failed', message };
	}
	if (!syncDue(connection, now, options.manual === true)) return { ...base, status: 'skipped' };

	try {
		const { from, to } = syncWindow(connection, adapter.backfillDays, now);
		const fetched = await adapter.fetchDays({ clientId, from, to, now });

		const syncedAt = now.toISOString();
		const rows = fetched
			.map((raw) => normalizeDay(raw))
			.filter((day) => day !== null && day.date >= from && day.date <= to)
			.map((day) =>
				restrictDay(day!, { provides: provider.provides, permissions: connection.permissions })
			)
			.filter((day) => day !== null)
			.map((day) => ({
				client_id: clientId,
				source: connection.provider,
				recorded_on: day.date,
				steps: day.steps,
				sleep_minutes: day.sleep_minutes,
				sleep_score: day.sleep_score,
				avg_heart_rate: day.avg_heart_rate,
				synced_at: syncedAt
			}));

		for (let index = 0; index < rows.length; index += batchSize) {
			const { error } = await supabase
				.from('wearable_daily_metrics')
				.upsert(rows.slice(index, index + batchSize), {
					onConflict: 'client_id,source,recorded_on'
				});
			if (error) throw error;
		}

		await recordAttempt(supabase, clientId, connection, {
			status: 'connected',
			last_error: null,
			last_synced_at: syncedAt,
			last_attempt_at: syncedAt
		});
		return { ...base, status: 'synced', days: rows.length };
	} catch (error) {
		console.error(`Wearable sync failed for ${connection.provider}`, error);
		const message = 'Last sync failed. Will retry.';
		await recordAttempt(supabase, clientId, connection, {
			status: 'error',
			last_error: message,
			last_attempt_at: now.toISOString()
		});
		return { ...base, status: 'failed', message };
	}
}

/** Syncs every connection a client has, one after another. */
export async function syncConnections(
	supabase: SupabaseClient,
	clientId: string,
	connections: WearableConnection[],
	options: SyncOptions
): Promise<SyncOutcome[]> {
	const outcomes: SyncOutcome[] = [];
	for (const connection of connections)
		outcomes.push(await syncConnection(supabase, clientId, connection, options));
	return outcomes;
}
