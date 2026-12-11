import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/i18n/index.ts';
import type { PageServerLoad } from './$types';

/** `url.search` is carried along so `?range=90` bookmarks keep their range. */
export const load: PageServerLoad = ({ url }) => {
	redirect(307, localizeHref('/admin/analytics/human') + url.search);
};
