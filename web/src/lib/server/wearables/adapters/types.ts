import type { RawDay } from '$lib/wearables/normalize';

export type SyncRequest = {
	clientId: string;
	/** First and last day wanted, YYYY-MM-DD, inclusive. */
	from: string;
	to: string;
	now: Date;
};

/**
 * What a provider has to supply. An adapter talks to one platform and returns days in the common
 * shape; it never touches the database, permissions or charts. `fetchDays` may return more than
 * was asked for or odd values: `normalizeDay` and the client's permissions are applied afterwards.
 *
 * To add a provider: describe it in `$lib/wearables/providers.ts` with status `ready`, write an
 * adapter here, and register it in `./index.ts`. A provider that needs sign-in credentials also
 * needs somewhere to keep them; see the note in the wearables migration.
 */
export interface WearableAdapter {
	readonly id: string;
	/** How many days to fetch the first time a client connects. */
	readonly backfillDays: number;
	fetchDays(request: SyncRequest): Promise<RawDay[]>;
}
