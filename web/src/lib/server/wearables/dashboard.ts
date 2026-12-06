import type { SupabaseClient } from '@supabase/supabase-js';
import { loadTargets } from '$lib/server/coaching/progress';
import { loadConnections, loadDays } from './connections';

/**
 * Everything the wearables dashboard draws for one client: their devices, the merged daily figures
 * for the last six months, and the coach's daily step target (the line on the steps chart).
 * Row-level security scopes every query, so a client only gets their own rows.
 */
export async function loadWearableDashboard(
	supabase: SupabaseClient,
	clientId: string,
	today: string
) {
	const [connections, days, targets] = await Promise.all([
		loadConnections(supabase, clientId),
		loadDays(supabase, clientId, today),
		loadTargets(supabase, clientId)
	]);
	return { connections, days, stepTarget: targets.daily_steps_target, today };
}
