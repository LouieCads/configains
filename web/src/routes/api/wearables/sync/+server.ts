import { json, type RequestHandler } from '@sveltejs/kit';
import { requireClient } from '$lib/server/auth/client';
import { requireSameOrigin } from '$lib/server/auth/origin';
import { readJsonObject } from '$lib/server/request';
import { sampleEnabled } from '$lib/server/wearables/config';
import { loadConnections } from '$lib/server/wearables/connections';
import { syncConnections } from '$lib/server/wearables/sync';

/**
 * Pulls new readings from the signed-in client's devices. The page calls it on its own while it is
 * open (`manual` false) and when the client presses "Sync now" (`manual` true). Each connection is
 * paced on the server, so asking more often than allowed just reports "skipped".
 */
export const POST: RequestHandler = async (event) => {
	requireSameOrigin(event);
	const { user } = await requireClient(event);
	const body = await readJsonObject(event.request, 'Invalid sync request.');

	const connections = await loadConnections(event.locals.supabase, user.id);
	const outcomes = await syncConnections(event.locals.supabase, user.id, connections, {
		manual: body.manual === true,
		sample: sampleEnabled()
	});
	return json({ outcomes }, { headers: { 'Cache-Control': 'private, no-store' } });
};
