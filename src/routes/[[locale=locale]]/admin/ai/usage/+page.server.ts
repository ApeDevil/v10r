import { AI_PAGE_SIZE } from '#lib/server/admin/config.ts';
import { getUsersNearConversationLimit } from '#lib/server/ai/conversation-quota.ts';
import {
	getConversationsList,
	getMessageVolumeByDay,
	getTopUsersByConversations,
} from '#lib/server/db/ai/admin-queries.ts';
import { safeDeferPromise } from '#lib/server/http/defer.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { readPage } from '#lib/server/http/pagination.ts';
import { withShownAddress } from '#lib/server/shown-address.ts';
import type { PageServerLoad } from './$types';

async function listConversations(filters: Parameters<typeof getConversationsList>[0]) {
	const listed = await getConversationsList(filters);
	return { ...listed, entries: withShownAddress(listed.entries, 'userEmail') };
}

export const load: PageServerLoad = async ({ url, locals }) => {
	requireAdmin(locals);

	const page = readPage(url);
	const userId = url.searchParams.get('user') || undefined;

	const [topUsers, usersNearLimit] = await Promise.all([
		getTopUsersByConversations(10),
		getUsersNearConversationLimit(),
	]);

	return {
		title: 'AI Usage',
		topUsers: withShownAddress(topUsers, 'email'),
		usersNearLimit: withShownAddress(usersNearLimit, 'email'),
		filters: { page, userId },
		conversations: safeDeferPromise(listConversations({ userId, page, pageSize: AI_PAGE_SIZE }), {
			entries: [],
			total: 0,
			totalPages: 1,
		}),
		messageVolume: safeDeferPromise(getMessageVolumeByDay(30), []),
	};
};
