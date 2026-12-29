import * as v from 'valibot';
import { formatDate, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { listJoinedTribesQuerySchema } from '#lib/schemas/tribe/follow.ts';
import { highestAdmittedAgeLevel } from '#lib/server/age-gate/index.ts';
import { requireAuth } from '#lib/server/http/guards.ts';
import { listJoinedTribes } from '#lib/server/tribe/follow/index.ts';
import { registeredSeedTypes } from '#lib/server/tribe/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	const { user } = requireAuth(locals, url.pathname + url.search);
	setHeaders({ 'Cache-Control': 'no-store, private' });
	const { locale } = locals;

	const query = v.safeParse(listJoinedTribesQuerySchema, { cursor: url.searchParams.get('cursor') ?? undefined });
	const cursor = query.success ? query.output.cursor : undefined;
	const highestAdmitted = await highestAdmittedAgeLevel(user.id);
	const page = await listJoinedTribes({ userId: user.id, locale, highestAdmitted }, cursor);
	const address = localizeHref('/account/tribes', { locale });

	return {
		title: m.nav_my_tribes({}, { locale }),
		tribes: page.tribes.map(({ seed, link, joinedAt, lastActivityAt, hasNews, isFollowing }) => ({
			seed,
			link,
			hasNews,
			isFollowing,
			canFollow: link !== null && registeredSeedTypes.get(seed.type)?.actions.includes('follow') === true,
			dates: m.tribe_follow_dates(
				{ joined: formatDate(new Date(joinedAt), locale), active: formatDate(new Date(lastActivityAt), locale) },
				{ locale },
			),
		})),
		newestHref: cursor ? address : null,
		olderHref: page.nextCursor ? `${address}?cursor=${page.nextCursor}` : null,
		copy: {
			intro: m.tribe_follow_intro({}, { locale }),
			emptyTitle: m.tribe_follow_empty_title({}, { locale }),
			emptyBody: m.tribe_follow_empty_body({}, { locale }),
			news: m.tribe_follow_news({}, { locale }),
			withheld: m.tribe_follow_withheld({}, { locale }),
			newest: m.tribe_follow_newest({}, { locale }),
			older: m.tribe_follow_older({}, { locale }),
		},
	};
};
