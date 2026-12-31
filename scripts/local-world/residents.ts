import { makeSignature } from 'better-auth/crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { SESSION_EXPIRES_IN } from '../../src/lib/server/auth/config.ts';
import { session, tribeMember, user, userPreferences } from '../../src/lib/server/db/schema/index.ts';
import { joinTribe, openTribe } from '../../src/lib/server/tribe/open-tribe.ts';
import type { TribeSeed } from '../../src/lib/tribe/seed.ts';
import type { WorldDatabase } from './world-database.ts';
import { ADMIN_ID, type SiteMode, siteVariables } from './world-environment.ts';
import { CHECKOUT, SITE_ORIGIN } from './world-places.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const COOKIE = 'better-auth.session_token';

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

export interface Resident {
	id: string;
	name: string;
	/** Fits Playwright's `context.addCookies`; `name=value` is the header of a script. */
	cookie: { name: string; value: string; url: string; secure: boolean };
}

/** A person with an account of that age, signed in now. The administrator is always the same person. */
export async function createResident(
	database: WorldDatabase,
	past: { name: string; accountDays: number; isAdmin?: boolean },
	mode: SiteMode,
): Promise<Resident> {
	const { name, accountDays, isAdmin = false } = past;
	const id = isAdmin ? ADMIN_ID : `resident-${crypto.randomUUID()}`;
	const createdAt = daysAgo(accountDays);
	await database
		.insert(user)
		.values({ id, name, email: `${id}@local.invalid`, emailVerified: true, createdAt, updatedAt: createdAt })
		.onConflictDoUpdate({ target: user.id, set: { name, createdAt } });
	await database.insert(userPreferences).values({ userId: id, transparencySeenAt: createdAt }).onConflictDoNothing();

	const token = crypto.randomUUID().replaceAll('-', '');
	await database.insert(session).values({
		id: crypto.randomUUID(),
		userId: id,
		token,
		expiresAt: new Date(Date.now() + SESSION_EXPIRES_IN * 1000),
	});
	const signature = await makeSignature(token, siteVariables(CHECKOUT, mode).BETTER_AUTH_SECRET);
	const secure = mode === 'build';
	return {
		id,
		name,
		cookie: {
			name: secure ? `__Secure-${COOKIE}` : COOKIE,
			value: encodeURIComponent(`${token}.${signature}`),
			url: secure ? SITE_ORIGIN.replace('http:', 'https:') : SITE_ORIGIN,
			secure,
		},
	};
}

export async function joinTribeInThePast(
	database: WorldDatabase,
	membership: { seed: TribeSeed; userIds: string[]; memberDays: number },
): Promise<void> {
	await database.transaction(async (tx) => {
		const tribeId = await openTribe(tx, membership.seed);
		for (const userId of membership.userIds) await joinTribe(tx, tribeId, userId);
		const joinedAt = daysAgo(membership.memberDays);
		await tx
			.update(tribeMember)
			.set({ joinedAt, lastVisitedAt: joinedAt })
			.where(and(eq(tribeMember.tribeId, tribeId), inArray(tribeMember.userId, membership.userIds)));
	});
}
