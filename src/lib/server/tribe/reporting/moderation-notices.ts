import { describeFailure } from '#lib/server/errors/index.ts';
import { sendNotification } from '#lib/server/notifications/index.ts';
import { type TribeSeed, tribeHash } from '#lib/tribe/seed.ts';
import { registeredSeedTypes } from '../registered-seed-types.ts';
import type { AuthorNews } from './decide-report.ts';

export const REVIEW_PAGE = '/admin/tribe';

const AUTHOR_NEWS_KEYS = {
	hidden: 'notif_tribe_hidden',
	removed: 'notif_tribe_removed',
	restored: 'notif_tribe_restored',
	appeal_rejected: 'notif_tribe_appeal_rejected',
} as const satisfies Record<AuthorNews, string>;

export async function tellAuthor(authorId: string, news: AuthorNews, seed: TribeSeed, locale: string): Promise<void> {
	await delivered('author', async () => {
		const seedType = registeredSeedTypes.get(seed.type);
		const description = (await seedType?.describe([seed.id], locale))?.get(seed.id);
		await sendNotification({
			userId: authorId,
			type: 'comment',
			messageKey: AUTHOR_NEWS_KEYS[news],
			actionUrl: description && description.href + tribeHash(seed),
		});
	});
}

export async function alertAdministrators(administratorIds: readonly string[]): Promise<void> {
	await Promise.all(
		administratorIds.map((userId) =>
			delivered('administrator', () =>
				sendNotification({
					userId,
					type: 'security',
					messageKey: 'notif_tribe_child_safety',
					actionUrl: REVIEW_PAGE,
				}),
			),
		),
	);
}

async function delivered(recipient: string, send: () => Promise<unknown>): Promise<void> {
	try {
		await send();
	} catch (error) {
		console.error('[tribe] moderation notice not sent:', describeFailure(error, { recipient }));
	}
}
