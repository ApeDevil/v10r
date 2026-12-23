import * as m from '#lib/paraglide/messages.js';
import { listOwnFeedback } from '#lib/server/feedback/index.ts';
import { requireAuth } from '#lib/server/http/guards.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { user } = requireAuth(locals, url.pathname + url.search);
	const offsetParam = Number(url.searchParams.get('offset') ?? '0');
	const offset = Number.isSafeInteger(offsetParam) && offsetParam >= 0 ? offsetParam : 0;
	const list = await listOwnFeedback(user.id, { offset });
	return {
		title: m.nav_my_feedback(),
		...list,
		items: list.items.map((item) => ({ ...item, submittedAt: item.submittedAt.toISOString() })),
	};
};
