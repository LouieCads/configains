import { fail, redirect } from '@sveltejs/kit';
import { requireClient } from '$lib/server/auth/client';
import { requireSameOrigin } from '$lib/server/auth/origin';
import { isUuid } from '$lib/coaching/text';
import { sampleEnabled } from '$lib/server/wearables/config';
import {
	connectProvider,
	deleteAllData,
	disconnectProvider,
	loadConnections,
	updatePermissions
} from '$lib/server/wearables/connections';
import { syncConnections } from '$lib/server/wearables/sync';
import { providerListing } from '$lib/wearables/providers';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { user } = await requireClient(event);
	event.setHeaders({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' });
	return {
		connections: await loadConnections(event.locals.supabase, user.id),
		providers: providerListing(sampleEnabled())
	};
};

const text = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');

export const actions = {
	/** Connects a device with the permissions the client ticked, then fetches its first readings. */
	connect: async (event) => {
		requireSameOrigin(event);
		const { user } = await requireClient(event);
		const form = await event.request.formData();
		const sample = sampleEnabled();

		const result = await connectProvider(
			event.locals.supabase,
			user.id,
			text(form.get('provider')),
			form.getAll('permissions'),
			sample
		);
		if (!result.ok) return fail(400, { ok: false, message: result.message });

		// A first sync now means the dashboard has something to show as soon as the client lands on it.
		await syncConnections(event.locals.supabase, user.id, [result.connection], {
			manual: true,
			sample
		});
		redirect(303, '/app/wearables');
	},

	permissions: async (event) => {
		requireSameOrigin(event);
		const { user } = await requireClient(event);
		const form = await event.request.formData();
		const id = text(form.get('connection'));
		if (!isUuid(id)) return fail(400, { ok: false, message: 'That device is not connected.' });

		const result = await updatePermissions(
			event.locals.supabase,
			user.id,
			id,
			form.getAll('permissions')
		);
		if (!result.ok) return fail(400, { ok: false, message: result.message });
		return { ok: true, message: 'Sharing updated. Existing data is kept.' };
	},

	disconnect: async (event) => {
		requireSameOrigin(event);
		const { user } = await requireClient(event);
		const form = await event.request.formData();
		const id = text(form.get('connection'));
		if (!isUuid(id)) return fail(400, { ok: false, message: 'That device is not connected.' });

		const deleteData = form.get('delete_data') === 'on';
		const result = await disconnectProvider(event.locals.supabase, user.id, id, deleteData);
		if (!result.ok) return fail(400, { ok: false, message: result.message });
		return {
			ok: true,
			message: deleteData ? 'Device disconnected and its data deleted.' : 'Device disconnected.'
		};
	},

	deleteData: async (event) => {
		requireSameOrigin(event);
		const { user } = await requireClient(event);
		const result = await deleteAllData(event.locals.supabase, user.id);
		if (!result.ok) return fail(400, { ok: false, message: result.message });
		return { ok: true, message: 'All of your wearable data was deleted.' };
	}
} satisfies Actions;
