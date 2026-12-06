// Reading and changing a client's wearable connections and data. Row-level security scopes every
// query to the signed-in client (or lets the coach read), so these never filter on trust alone.
import type { SupabaseClient } from '@supabase/supabase-js';
import { shiftDays } from '$lib/coaching/progress';
import { canConnect, findProvider, isReady, providedMetrics } from '$lib/wearables/providers';
import {
	cleanPermissions,
	type DailyMetrics,
	type WearableConnection,
	type WearableDayRow,
	type WearableMetric
} from '$lib/wearables/types';
import { mergeSources } from '$lib/wearables/merge';
import { historyDays } from './sync';

const connectionColumns =
	'id, provider, status, permissions, connected_at, last_synced_at, last_attempt_at, last_error';

type ConnectionRow = Omit<WearableConnection, 'permissions'> & { permissions: unknown };

function toConnection(row: ConnectionRow): WearableConnection {
	return { ...row, permissions: cleanPermissions(row.permissions) };
}

export async function loadConnections(
	supabase: SupabaseClient,
	clientId: string
): Promise<WearableConnection[]> {
	const { data, error } = await supabase
		.from('wearable_connections')
		.select(connectionColumns)
		.eq('client_id', clientId)
		.order('connected_at', { ascending: true });
	if (error) throw error;
	return ((data ?? []) as ConnectionRow[]).map(toConnection);
}

type DayQueryRow = {
	recorded_on: string;
	source: string;
	steps: number | null;
	sleep_minutes: number | null;
	sleep_score: number | null;
	avg_heart_rate: number | null;
	synced_at: string;
};

/** The merged daily figures for the last `days` days, oldest first. */
export async function loadDays(
	supabase: SupabaseClient,
	clientId: string,
	today: string,
	days = historyDays
): Promise<DailyMetrics[]> {
	const { data, error } = await supabase
		.from('wearable_daily_metrics')
		.select('recorded_on, source, steps, sleep_minutes, sleep_score, avg_heart_rate, synced_at')
		.eq('client_id', clientId)
		.gte('recorded_on', shiftDays(today, -days))
		.order('recorded_on', { ascending: false })
		.limit(1000);
	if (error) throw error;
	const rows: WearableDayRow[] = ((data ?? []) as DayQueryRow[]).map(
		({ recorded_on, ...rest }) => ({
			...rest,
			date: recorded_on
		})
	);
	return mergeSources(rows);
}

/**
 * Device figures for pages that are not about devices (the weekly plan, the step chart). A problem
 * here, such as the migration not being applied yet, must never take those pages down.
 */
export async function loadDeviceDays(
	supabase: SupabaseClient,
	clientId: string,
	today: string,
	days = historyDays
): Promise<DailyMetrics[]> {
	try {
		return await loadDays(supabase, clientId, today, days);
	} catch (error) {
		console.error('Wearable data could not be loaded', error);
		return [];
	}
}

export type ChangeResult<T extends object = object> =
	({ ok: true } & T) | { ok: false; message: string };

const generic = 'That did not work. Try again.';

/** Connects a provider with the permissions the client chose (limited to what it can report). */
export async function connectProvider(
	supabase: SupabaseClient,
	clientId: string,
	providerId: string,
	requested: unknown,
	sample: boolean
): Promise<ChangeResult<{ connection: WearableConnection }>> {
	const provider = findProvider(providerId);
	if (!provider) return { ok: false, message: 'That device is not supported.' };
	if (!canConnect(provider, sample))
		return {
			ok: false,
			message: provider.status === 'planned' ? provider.reason : 'That device is not available.'
		};
	if (!isReady(provider)) return { ok: false, message: 'That device is not available.' };

	const offered = providedMetrics(provider);
	const permissions = cleanPermissions(requested).filter((metric) => offered.includes(metric));
	if (permissions.length === 0) return { ok: false, message: 'Choose something to share first.' };

	const { data, error } = await supabase
		.from('wearable_connections')
		.insert({ client_id: clientId, provider: provider.id, permissions })
		.select(connectionColumns)
		.single();
	if (error?.code === '23505')
		return { ok: false, message: `${provider.name} is already connected.` };
	if (error || !data) {
		console.error('Wearable connection could not be saved', error);
		return { ok: false, message: generic };
	}
	return { ok: true, connection: toConnection(data as ConnectionRow) };
}

/** Changes what a connection shares. Already-synced data is kept until the client deletes it. */
export async function updatePermissions(
	supabase: SupabaseClient,
	clientId: string,
	connectionId: string,
	requested: unknown
): Promise<ChangeResult> {
	const { data: existing, error: readError } = await supabase
		.from('wearable_connections')
		.select('provider')
		.eq('id', connectionId)
		.eq('client_id', clientId)
		.maybeSingle();
	if (readError) return { ok: false, message: generic };
	const provider = existing ? findProvider(existing.provider as string) : undefined;
	if (!existing || !isReady(provider))
		return { ok: false, message: 'That device is not connected.' };

	const offered = providedMetrics(provider);
	const permissions = cleanPermissions(requested).filter((metric): metric is WearableMetric =>
		offered.includes(metric)
	);
	if (permissions.length === 0)
		return { ok: false, message: 'Share at least one thing, or disconnect.' };

	const { error } = await supabase
		.from('wearable_connections')
		.update({ permissions })
		.eq('id', connectionId)
		.eq('client_id', clientId);
	if (error) return { ok: false, message: generic };
	return { ok: true };
}

/** Disconnects a device, and with `deleteData` also erases what it synced. */
export async function disconnectProvider(
	supabase: SupabaseClient,
	clientId: string,
	connectionId: string,
	deleteData: boolean
): Promise<ChangeResult> {
	const { data: existing, error: readError } = await supabase
		.from('wearable_connections')
		.select('provider')
		.eq('id', connectionId)
		.eq('client_id', clientId)
		.maybeSingle();
	if (readError) return { ok: false, message: generic };
	if (!existing) return { ok: false, message: 'That device is not connected.' };

	// Data goes first: if that fails the connection stays, so the client can try again.
	if (deleteData) {
		const { error } = await supabase
			.from('wearable_daily_metrics')
			.delete()
			.eq('client_id', clientId)
			.eq('source', existing.provider as string);
		if (error) return { ok: false, message: 'Your data could not be deleted. Try again.' };
	}
	const { error } = await supabase
		.from('wearable_connections')
		.delete()
		.eq('id', connectionId)
		.eq('client_id', clientId);
	if (error) return { ok: false, message: generic };
	return { ok: true };
}

/** Erases every wearable reading the client has, from every device. */
export async function deleteAllData(
	supabase: SupabaseClient,
	clientId: string
): Promise<ChangeResult> {
	const { error } = await supabase
		.from('wearable_daily_metrics')
		.delete()
		.eq('client_id', clientId);
	if (error) return { ok: false, message: 'Your data could not be deleted. Try again.' };
	return { ok: true };
}
