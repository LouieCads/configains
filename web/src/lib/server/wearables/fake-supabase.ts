// A stand-in for the Supabase client in tests. Every query-builder call is recorded in order, and
// awaiting the query returns whatever the test's `respond` function says for that table and operation.
import type { SupabaseClient } from '@supabase/supabase-js';

export type Call = { table: string; operation: string; steps: [string, unknown[]][] };
type Result = { data?: unknown; error?: { code?: string; message: string } | null };

export function fakeSupabase(respond: (call: Call) => Result = () => ({})) {
	const calls: Call[] = [];
	const supabase = {
		from: (table: string) => {
			const steps: [string, unknown[]][] = [];
			const builder: unknown = new Proxy(
				{},
				{
					get: (_target, property) => {
						if (property === 'then')
							return (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
								const call: Call = { table, operation: String(steps[0]?.[0] ?? ''), steps };
								calls.push(call);
								const { data = null, error = null } = respond(call);
								return Promise.resolve({ data, error }).then(resolve, reject);
							};
						return (...args: unknown[]) => {
							steps.push([String(property), args]);
							return builder;
						};
					}
				}
			);
			return builder;
		}
	} as unknown as SupabaseClient;
	return { supabase, calls };
}

/** The first argument of the first step with this name, e.g. the rows passed to `upsert`. */
export function argOf(call: Call, step: string): unknown {
	return call.steps.find(([name]) => name === step)?.[1][0];
}

/** Every `.eq(column, value)` filter on the query. */
export function filtersOf(call: Call): Record<string, unknown> {
	return Object.fromEntries(
		call.steps.filter(([name]) => name === 'eq').map(([, args]) => [args[0] as string, args[1]])
	);
}
