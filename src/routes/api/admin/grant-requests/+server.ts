import { listPendingRequests } from '#lib/server/auth/grant-requests.ts';
import { guardApiAdmin } from '#lib/server/http/guards.ts';
import { apiOk } from '#lib/server/http/response.ts';
import { withShownAddress } from '#lib/server/shown-address.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	const guard = guardApiAdmin(locals);
	if ('error' in guard) return guard.error;

	const items = await listPendingRequests();
	return apiOk({ items: withShownAddress(items, 'userEmail') });
};
