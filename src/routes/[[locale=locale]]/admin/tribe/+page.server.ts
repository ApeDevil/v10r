import { requireAdmin } from '#lib/server/http/guards.ts';
import { listReviewQueue } from '#lib/server/tribe/reporting/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);
	return { title: 'Tribe · Admin', ...(await listReviewQueue()) };
};
