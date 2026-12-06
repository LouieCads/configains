import { describe, expect, it } from 'vitest';
import { argOf, fakeSupabase, filtersOf, type Call } from './fake-supabase';
import {
	connectProvider,
	deleteAllData,
	disconnectProvider,
	loadConnections,
	loadDays,
	updatePermissions
} from './connections';

const clientId = '22000000-0000-0000-0000-000000000001';
const connectionId = '22100000-0000-0000-0000-000000000001';
const saved = {
	id: connectionId,
	provider: 'demo_watch',
	status: 'connected',
	permissions: ['steps', 'sleep', 'heart_rate'],
	connected_at: '2026-11-10T00:00:00Z',
	last_synced_at: null,
	last_attempt_at: null,
	last_error: null
};

describe('connectProvider', () => {
	it('connects a sample device with the chosen permissions', async () => {
		const { supabase, calls } = fakeSupabase(() => ({ data: saved }));
		const result = await connectProvider(
			supabase,
			clientId,
			'demo_watch',
			['steps', 'sleep'],
			true
		);
		expect(result.ok).toBe(true);
		expect(argOf(calls[0], 'insert')).toEqual({
			client_id: clientId,
			provider: 'demo_watch',
			permissions: ['steps', 'sleep']
		});
	});

	it('only grants what the device can report', async () => {
		const { supabase, calls } = fakeSupabase(() => ({ data: { ...saved, provider: 'demo_band' } }));
		await connectProvider(
			supabase,
			clientId,
			'demo_band',
			['steps', 'sleep', 'heart_rate', 'bogus'],
			true
		);
		expect(argOf(calls[0], 'insert')).toMatchObject({ permissions: ['steps', 'sleep'] });
	});

	it('explains why a planned provider cannot be connected, without touching the database', async () => {
		const { supabase, calls } = fakeSupabase();
		const result = await connectProvider(supabase, clientId, 'apple_health', ['steps'], true);
		expect(result).toMatchObject({ ok: false, message: expect.stringMatching(/iPhone app/) });
		expect(calls).toEqual([]);
	});

	it('refuses an unknown device and a sample device when sample mode is off', async () => {
		const { supabase, calls } = fakeSupabase();
		expect(await connectProvider(supabase, clientId, 'nope', ['steps'], true)).toMatchObject({
			ok: false
		});
		expect(await connectProvider(supabase, clientId, 'demo_watch', ['steps'], false)).toMatchObject(
			{
				ok: false
			}
		);
		expect(calls).toEqual([]);
	});

	it('needs at least one thing to share', async () => {
		const { supabase, calls } = fakeSupabase();
		expect(await connectProvider(supabase, clientId, 'demo_watch', [], true)).toMatchObject({
			ok: false,
			message: 'Choose something to share first.'
		});
		expect(
			await connectProvider(supabase, clientId, 'demo_band', ['heart_rate'], true)
		).toMatchObject({
			ok: false
		});
		expect(calls).toEqual([]);
	});

	it('says so when the device is already connected', async () => {
		const { supabase } = fakeSupabase(() => ({ error: { code: '23505', message: 'duplicate' } }));
		expect(await connectProvider(supabase, clientId, 'demo_watch', ['steps'], true)).toEqual({
			ok: false,
			message: 'Demo watch is already connected.'
		});
	});
});

describe('updatePermissions', () => {
	const respond = (call: Call) =>
		call.operation === 'select' ? { data: { provider: 'demo_band' } } : {};

	it('saves the new permissions, limited to what the device reports', async () => {
		const { supabase, calls } = fakeSupabase(respond);
		const result = await updatePermissions(supabase, clientId, connectionId, [
			'sleep',
			'heart_rate'
		]);
		expect(result.ok).toBe(true);
		const update = calls.find((call) => call.operation === 'update')!;
		expect(argOf(update, 'update')).toEqual({ permissions: ['sleep'] });
		expect(filtersOf(update)).toEqual({ id: connectionId, client_id: clientId });
	});

	it('will not leave a device sharing nothing', async () => {
		const { supabase, calls } = fakeSupabase(respond);
		const result = await updatePermissions(supabase, clientId, connectionId, []);
		expect(result).toMatchObject({ ok: false, message: expect.stringMatching(/disconnect/) });
		expect(calls.some((call) => call.operation === 'update')).toBe(false);
	});

	it('reports a connection that is not there', async () => {
		const { supabase } = fakeSupabase(() => ({ data: null }));
		expect(await updatePermissions(supabase, clientId, connectionId, ['steps'])).toEqual({
			ok: false,
			message: 'That device is not connected.'
		});
	});
});

describe('disconnectProvider', () => {
	const respond = (call: Call) =>
		call.operation === 'select' ? { data: { provider: 'demo_watch' } } : {};

	it('removes only the connection and keeps the data by default', async () => {
		const { supabase, calls } = fakeSupabase(respond);
		expect((await disconnectProvider(supabase, clientId, connectionId, false)).ok).toBe(true);
		const deletes = calls.filter((call) => call.operation === 'delete');
		expect(deletes.map((call) => call.table)).toEqual(['wearable_connections']);
	});

	it("erases that device's data first when asked", async () => {
		const { supabase, calls } = fakeSupabase(respond);
		expect((await disconnectProvider(supabase, clientId, connectionId, true)).ok).toBe(true);
		const deletes = calls.filter((call) => call.operation === 'delete');
		expect(deletes.map((call) => call.table)).toEqual([
			'wearable_daily_metrics',
			'wearable_connections'
		]);
		expect(filtersOf(deletes[0])).toEqual({ client_id: clientId, source: 'demo_watch' });
	});

	it('keeps the connection if the data could not be erased, so the client can retry', async () => {
		const { supabase, calls } = fakeSupabase((call) =>
			call.operation === 'delete' && call.table === 'wearable_daily_metrics'
				? { error: { message: 'boom' } }
				: respond(call)
		);
		expect(await disconnectProvider(supabase, clientId, connectionId, true)).toMatchObject({
			ok: false
		});
		expect(
			calls.some((call) => call.operation === 'delete' && call.table === 'wearable_connections')
		).toBe(false);
	});
});

describe('deleteAllData', () => {
	it("erases the client's readings from every device", async () => {
		const { supabase, calls } = fakeSupabase();
		expect((await deleteAllData(supabase, clientId)).ok).toBe(true);
		expect(calls[0].table).toBe('wearable_daily_metrics');
		expect(filtersOf(calls[0])).toEqual({ client_id: clientId });
	});
});

describe('loading', () => {
	it('reads connections with their permissions cleaned', async () => {
		const { supabase } = fakeSupabase(() => ({
			data: [{ ...saved, permissions: ['sleep', 'junk', 'steps'] }]
		}));
		const [connection] = await loadConnections(supabase, clientId);
		expect(connection.permissions).toEqual(['steps', 'sleep']);
	});

	it('merges rows from several devices into one day', async () => {
		const row = (source: string, synced_at: string, over: object) => ({
			recorded_on: '2026-11-10',
			source,
			steps: null,
			sleep_minutes: null,
			sleep_score: null,
			avg_heart_rate: null,
			synced_at,
			...over
		});
		const { supabase } = fakeSupabase(() => ({
			data: [
				row('demo_band', '2026-11-10T20:00:00Z', { steps: 9000 }),
				row('demo_watch', '2026-11-10T08:00:00Z', { steps: 4000, avg_heart_rate: 66 })
			]
		}));
		expect(await loadDays(supabase, clientId, '2026-11-10')).toEqual([
			{
				date: '2026-11-10',
				steps: 9000,
				sleep_minutes: null,
				sleep_score: null,
				avg_heart_rate: 66
			}
		]);
	});

	it('throws a read failure so the wearables page can say so', async () => {
		const { supabase } = fakeSupabase(() => ({ error: { message: 'nope' } }));
		await expect(loadDays(supabase, clientId, '2026-11-10')).rejects.toMatchObject({
			message: 'nope'
		});
	});
});
