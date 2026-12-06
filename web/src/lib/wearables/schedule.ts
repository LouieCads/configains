// When a connection is due for a sync. Shared: the browser decides whether to ask, and the server
// makes the same check, so a page left open or a second tab cannot over-ask a provider.
import type { WearableConnection } from './types';

/** A page that is open checks this often; the server also refuses to sync a connection sooner. */
export const autoSyncMinutes = 15;
/** "Sync now" may be pressed again after this long. */
export const manualSyncSeconds = 30;

/** Is it time to sync this connection? Paced from the last try, so a failing provider is not hammered. */
export function syncDue(
	connection: Pick<WearableConnection, 'last_attempt_at'>,
	now: Date,
	manual: boolean
): boolean {
	if (!connection.last_attempt_at) return true;
	const last = Date.parse(connection.last_attempt_at);
	if (Number.isNaN(last)) return true;
	const waitMs = manual ? manualSyncSeconds * 1000 : autoSyncMinutes * 60_000;
	return now.getTime() - last >= waitMs;
}
