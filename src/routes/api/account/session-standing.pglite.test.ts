import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthBrowser } from '#lib/server/auth/auth-browser.fixtures.ts';
import { session, user } from '#lib/server/db/schema/auth/_better-auth.ts';

const ORIGIN = 'https://www.v10r.test';
process.env.BETTER_AUTH_URL = ORIGIN;
for (const name of ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) {
	process.env[name] ||= 'test';
}

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));
const mailedCodes = vi.hoisted(() => [] as string[]);
vi.mock('#lib/server/notifications/index.ts', () => ({ sendNotification: vi.fn(async () => {}) }));
vi.mock('#lib/server/auth/send-auth-email.ts', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => mailedCodes.push(code),
	magicLinkTemplate: (url: string) => url,
}));

const { auth } = await import('#lib/server/auth/index.ts');
const { db } = await import('#lib/server/db/index.ts');
const { readSessionStanding } = await import('#lib/server/auth/revocation.ts');

const newEmail = () => `${crypto.randomUUID()}@example.test`;
const openBrowser = () => new AuthBrowser(auth.handler, ORIGIN, mailedCodes);
const sessionsOf = async (userId: string) =>
	(await db.select({ token: session.token }).from(session).where(eq(session.userId, userId))).map(({ token }) => token);

describe('without the shared store, a session is judged by its row', () => {
	const HOLDER = 'usr_standing_holder';
	const OTHER = 'usr_standing_other';
	const TOKEN = 'standing-token';
	const standing = (userId = HOLDER) => readSessionStanding({ userId, createdAt: new Date(), token: TOKEN });

	beforeAll(async () => {
		await db
			.insert(user)
			.values([HOLDER, OTHER].map((id) => ({ id, email: `${id}@example.test`, name: id, emailVerified: true })));
	});

	beforeEach(async () => {
		await db.update(user).set({ banned: false }).where(eq(user.id, HOLDER));
		await db.delete(session).where(eq(session.userId, HOLDER));
		await db.insert(session).values({
			id: 'ses_standing',
			userId: HOLDER,
			token: TOKEN,
			expiresAt: new Date(Date.now() + 60_000),
		});
	});

	it('honours a session whose row is there', async () => {
		expect(await standing()).toBe('live');
	});

	it.each([
		['was deleted', () => db.delete(session).where(eq(session.token, TOKEN))],
		[
			'has expired',
			() =>
				db
					.update(session)
					.set({ expiresAt: new Date(Date.now() - 1_000) })
					.where(eq(session.token, TOKEN)),
		],
		['belongs to a suspended account', () => db.update(user).set({ banned: true }).where(eq(user.id, HOLDER))],
	])('refuses a session whose row %s', async (_what, change) => {
		await change();
		expect(await standing()).toBe('revoked');
	});

	it('refuses the token when another account presents it', async () => {
		expect(await standing(OTHER)).toBe('revoked');
	});
});

describe('turning two-step verification off', () => {
	it('ends the other sessions of that account and no session of anyone else', async () => {
		const email = newEmail();
		const acting = openBrowser();
		const userId = await acting.signIn(email);
		await acting.enrolTotp();
		await openBrowser().signIn(email);
		const bystanderId = await openBrowser().signIn(newEmail());
		expect(await sessionsOf(userId)).toHaveLength(2);

		expect((await acting.post('/two-factor/disable')).status).toBe(200);

		const actingToken = decodeURIComponent(acting.jar.get('better-auth.session_token') ?? '').split('.')[0];
		expect(await sessionsOf(userId)).toEqual([actingToken]);
		expect(await sessionsOf(bystanderId)).toHaveLength(1);
	});
});
