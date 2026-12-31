import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { baseLocale, isLocale, type Locale, localizeHref } from '#lib/i18n/index.ts';
import { admitsAgeLevel, UNPROVEN_AGE_LEVEL } from '#lib/server/age-gate/index.ts';
import { db } from '#lib/server/db/index.ts';
import { userPreferences } from '#lib/server/db/schema/personalization/user-preferences.ts';
import { tribe, tribeFollow } from '#lib/server/db/schema/tribe/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { type NotificationMessageKey, sendNotification } from '#lib/server/notifications/index.ts';
import { effectiveAgeLevel } from '#lib/tribe/age.ts';
import { type TribeSeed, tribeHash } from '#lib/tribe/seed.ts';
import { registeredSeedTypes } from '../registered-seed-types.ts';
import type { SeedDescription, SeedTypes } from '../seed-types.ts';
import { recordTribeVisit } from './record-visit.ts';

export const NOTICES_PER_POST = 100;
const NOTICES_AT_ONCE = 10;

async function claimFollowersToNotify(tribeId: string, authorId: string): Promise<string[]> {
	const waiting = db
		.select({ userId: tribeFollow.userId })
		.from(tribeFollow)
		.where(and(eq(tribeFollow.tribeId, tribeId), isNull(tribeFollow.noticeSentAt), ne(tribeFollow.userId, authorId)))
		.orderBy(tribeFollow.userId)
		.limit(NOTICES_PER_POST)
		.for('update', { skipLocked: true });
	const claimed = await db
		.update(tribeFollow)
		.set({ noticeSentAt: sql`now()` })
		.where(and(eq(tribeFollow.tribeId, tribeId), inArray(tribeFollow.userId, waiting)))
		.returning({ userId: tribeFollow.userId });
	return claimed.map(({ userId }) => userId);
}

async function releaseClaims(tribeId: string, userIds: string[]): Promise<void> {
	await db
		.update(tribeFollow)
		.set({ noticeSentAt: null })
		.where(and(eq(tribeFollow.tribeId, tribeId), inArray(tribeFollow.userId, userIds)));
}

async function localesOf(userIds: string[]): Promise<Map<string, Locale>> {
	const chosen = await db
		.select({ userId: userPreferences.userId, locale: userPreferences.locale })
		.from(userPreferences)
		.where(inArray(userPreferences.userId, userIds));
	return new Map(chosen.map(({ userId, locale }) => [userId, isLocale(locale) ? locale : baseLocale]));
}

interface FollowNotice {
	messageKey: NotificationMessageKey;
	messageParams?: { title: string };
	actionUrl: string;
}

function noticeOf(
	seed: TribeSeed,
	description: SeedDescription,
	isForEveryReader: boolean,
	locale: Locale,
): FollowNotice {
	if (!isForEveryReader) {
		return { messageKey: 'tribe_follow_notice_unnamed', actionUrl: localizeHref('/account/tribes', { locale }) };
	}
	return {
		messageKey: 'tribe_follow_notice',
		messageParams: { title: description.title },
		actionUrl: description.href + tribeHash(seed),
	};
}

export async function announceTribePost(
	seed: TribeSeed,
	authorId: string,
	seedTypes: SeedTypes = registeredSeedTypes,
): Promise<void> {
	await recordTribeVisit(seed, authorId);
	const seedType = seedTypes.get(seed.type);
	if (!seedType?.actions.includes('follow')) return;

	const [opened] = await db
		.select({ id: tribe.id, communityAgeLevel: tribe.communityAgeLevel })
		.from(tribe)
		.where(and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id)));
	if (!opened) return;
	const followers = await claimFollowersToNotify(opened.id, authorId);
	if (followers.length === 0) return;

	const unsent = new Set(followers);
	try {
		const locales = await localesOf(followers);
		const localeOf = (userId: string) => locales.get(userId) ?? baseLocale;
		const descriptions = new Map(
			await Promise.all(
				[...new Set(followers.map(localeOf))].map(
					async (locale) => [locale, (await seedType.describe([seed.id], locale)).get(seed.id)] as const,
				),
			),
		);
		for (let start = 0; start < followers.length; start += NOTICES_AT_ONCE) {
			await Promise.all(
				followers.slice(start, start + NOTICES_AT_ONCE).map(async (userId) => {
					const locale = localeOf(userId);
					const description = descriptions.get(locale);
					if (!description) return;
					const ageLevel = effectiveAgeLevel(description.authorAgeLevel, opened.communityAgeLevel);
					const isForEveryReader = admitsAgeLevel(ageLevel, UNPROVEN_AGE_LEVEL);
					try {
						await sendNotification({
							userId,
							type: 'follow',
							...noticeOf(seed, description, isForEveryReader, locale),
						});
						unsent.delete(userId);
					} catch (err) {
						console.error('[tribe] notice not stored:', describeFailure(err));
					}
				}),
			);
		}
	} finally {
		if (unsent.size > 0) await releaseClaims(opened.id, [...unsent]);
	}
}
