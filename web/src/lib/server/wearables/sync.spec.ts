import { describe, expect, it } from 'vitest';
import type { WearableConnection } from '$lib/wearables/types';
import { argOf, fakeSupabase, filtersOf } from './fake-supabase';
import { syncConnection, syncConnections, syncWindow } from './sync';

const clientId = '21000000-0000-0000-0000-000000000001';
const now = new Date('2026-11-10T15:00:00Z');

const connection = (over: Partial<WearableConnection> = {}): WearableConnection => ({
	id: '21100000-0000-0000-0000-000000000001',
	provider: 'demo_watch',
	status: 'connected',
	permissions: ['steps', 'sleep', 'heart_rate'],
	connected_at: '2026-11-01T00:00:00Z',
	last_synced_at: null,
	last_attempt_at: null,
	last_error: null,
	...over
});

type Row = Record<string, unknown>;

describe('syncWindow', () => {
	it('starts with the provider backfill', () => {
		expect(syncWindow({ last_synced_at: null }, 90, now)).toEqual({
			from: '2026-08-12',
			to: '2026-11-10'
		});
	});
	it('then re-reads the last two days before the previous good sync', () => {
		expect(syncWindow({ last_synced_at: '2026-11-09T08:00:00Z' }, 90, now)).toEqual({
			from: '2026-11-07',
			to: '2026-11-10'
		});
	});
	it('never reaches back past the history the app reads', () => {
		expect(syncWindow({ last_synced_at: '2025-01-01T00:00:00Z' }, 90, now).from).toBe('2026-05-14');
		expect(syncWindow({ last_synced_at: null }, 400, now).from).toBe('2026-05-14');
	});
});

describe('syncConnection', () => {
	it('stores normalised days for the client and records the sync', async () => {
		const { supabase, calls } = fakeSupabase();
		const outcome = await syncConnection(supabase, clientId, connection(), { now, sample: true });

		expect(outcome.status).toBe('synced');
		const upsert = calls.find((call) => call.table === 'wearable_daily_metrics')!;
		const rows = argOf(upsert, 'upsert') as Row[];
		expect(outcome.days).toBe(rows.length);
		expect(rows.length).toBeGreaterThan(50);
		for (const row of rows) {
			expect(row.client_id).toBe(clientId);
			expect(row.source).toBe('demo_watch');
			expect(row.synced_at).toBe(now.toISOString());
			expect(String(row.recorded_on) <= '2026-11-10').toBe(true);
		}
		expect(upsert.steps.find(([name]) => name === 'upsert')![1][1]).toEqual({
			onConflict: 'client_id,source,recorded_on'
		});

		const update = calls.find((call) => call.table === 'wearable_connections')!;
		expect(argOf(update, 'update')).toEqual({
			status: 'connected',
			last_error: null,
			last_synced_at: now.toISOString(),
			last_attempt_at: now.toISOString()
		});
		expect(filtersOf(update)).toEqual({ id: connection().id, client_id: clientId });
	});

	it('stores only what the client agreed to share', async () => {
		const { supabase, calls } = fakeSupabase();
		await syncConnection(supabase, clientId, connection({ permissions: ['steps'] }), {
			now,
			sample: true
		});
		const rows = argOf(
			calls.find((c) => c.table === 'wearable_daily_metrics')!,
			'upsert'
		) as Row[];
		expect(rows.length).toBeGreaterThan(0);
		for (const row of rows) {
			expect(row.steps).not.toBeNull();
			expect(row.sleep_minutes).toBeNull();
			expect(row.sleep_score).toBeNull();
			expect(row.avg_heart_rate).toBeNull();
		}
	});

	it('leaves out what the device cannot report', async () => {
		const { supabase, calls } = fakeSupabase();
		await syncConnection(supabase, clientId, connection({ provider: 'demo_band' }), {
			now,
			sample: true
		});
		const rows = argOf(
			calls.find((c) => c.table === 'wearable_daily_metrics')!,
			'upsert'
		) as Row[];
		expect(rows.some((row) => row.sleep_minutes !== null)).toBe(true);
		for (const row of rows) {
			expect(row.sleep_score).toBeNull();
			expect(row.avg_heart_rate).toBeNull();
		}
	});

	it('only syncs recent days after the first time', async () => {
		const { supabase, calls } = fakeSupabase();
		await syncConnection(
			supabase,
			clientId,
			connection({
				last_synced_at: '2026-11-08T10:00:00Z',
				last_attempt_at: '2026-11-08T10:00:00Z'
			}),
			{ now, sample: true }
		);
		const rows = argOf(
			calls.find((c) => c.table === 'wearable_daily_metrics')!,
			'upsert'
		) as Row[];
		expect(rows.every((row) => String(row.recorded_on) >= '2026-11-06')).toBe(true);
		expect(rows.length).toBeLessThanOrEqual(5);
	});

	it('skips a connection that was tried a moment ago', async () => {
		const { supabase, calls } = fakeSupabase();
		const outcome = await syncConnection(
			supabase,
			clientId,
			connection({ last_attempt_at: '2026-11-10T14:55:00Z' }),
			{ now, sample: true }
		);
		expect(outcome.status).toBe('skipped');
		expect(calls).toEqual([]);
	});

	it('reports a failure and records it instead of throwing', async () => {
		const { supabase, calls } = fakeSupabase((call) =>
			call.table === 'wearable_daily_metrics'
				? { error: { code: '57014', message: 'timeout' } }
				: {}
		);
		const outcome = await syncConnection(supabase, clientId, connection(), { now, sample: true });
		expect(outcome.status).toBe('failed');
		expect(outcome.message).toMatch(/retry/);
		const update = calls.find((call) => call.table === 'wearable_connections')!;
		expect(argOf(update, 'update')).toMatchObject({
			status: 'error',
			last_attempt_at: now.toISOString()
		});
		// A failed sync must not move the "last good sync" forward.
		expect(argOf(update, 'update')).not.toHaveProperty('last_synced_at');
	});

	it('refuses a provider that has no adapter', async () => {
		const { supabase, calls } = fakeSupabase();
		const outcome = await syncConnection(supabase, clientId, connection({ provider: 'garmin' }), {
			now,
			sample: true
		});
		expect(outcome.status).toBe('failed');
		expect(calls.some((call) => call.table === 'wearable_daily_metrics')).toBe(false);
		expect(argOf(calls[0], 'update')).toMatchObject({ status: 'error' });
	});

	it('never makes up sample data when sample devices are off', async () => {
		const { supabase, calls } = fakeSupabase();
		const outcome = await syncConnection(supabase, clientId, connection(), { now, sample: false });
		expect(outcome.status).toBe('failed');
		expect(calls.some((call) => call.table === 'wearable_daily_metrics')).toBe(false);
	});
});

describe('syncConnections', () => {
	it('syncs each connection and keeps going when one fails', async () => {
		const { supabase } = fakeSupabase();
		const outcomes = await syncConnections(
			supabase,
			clientId,
			[connection({ id: 'a', provider: 'garmin' }), connection({ id: 'b', provider: 'demo_band' })],
			{ now, sample: true }
		);
		expect(outcomes.map((outcome) => [outcome.connectionId, outcome.status])).toEqual([
			['a', 'failed'],
			['b', 'synced']
		]);
	});
});
