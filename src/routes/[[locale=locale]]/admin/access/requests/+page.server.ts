import { fail } from '@sveltejs/kit';
import { approveRequest, denyRequest, listPendingRequests } from '#lib/server/auth/grant-requests.ts';
import { commandFields, readCommandFields } from '#lib/server/http/command-form.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { withShownAddress } from '#lib/server/shown-address.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);
	const items = await listPendingRequests();
	return { items: withShownAddress(items, 'userEmail') };
};

export const actions: Actions = {
	approve: async ({ request, locals }) => {
		const { user } = requireAdmin(locals);
		const command = await readCommandFields(request, ['id']);
		if (!command.ok) return fail(400, { error: 'id required' });
		const { id } = command.fields;
		try {
			await approveRequest({
				requestId: id,
				actor: { id: user.id, email: user.email },
				ipAddress: locals.clientIp,
			});
			return { approved: true };
		} catch {
			return fail(409, { error: 'Already resolved' });
		}
	},
	deny: async ({ request, locals }) => {
		const { user } = requireAdmin(locals);
		const fd = await request.formData();
		const command = commandFields(fd, ['id']);
		if (!command.ok) return fail(400, { error: 'id required' });
		const { id } = command.fields;
		const reasonValue = fd.get('reason');
		const reason = typeof reasonValue === 'string' && reasonValue ? reasonValue : undefined;
		try {
			await denyRequest({
				requestId: id,
				actor: { id: user.id, email: user.email },
				reason,
				ipAddress: locals.clientIp,
			});
			return { denied: true };
		} catch {
			return fail(409, { error: 'Already resolved' });
		}
	},
};
