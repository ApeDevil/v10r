import { expect, it, vi } from 'vitest';

const ORIGIN = 'https://www.v10r.test';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.GITHUB_CLIENT_ID ||= 'test';
process.env.GITHUB_CLIENT_SECRET ||= 'test';
process.env.GOOGLE_CLIENT_ID ||= 'test';
process.env.GOOGLE_CLIENT_SECRET ||= 'test';
process.env.DISCORD_CLIENT_ID = 'discord-client';
delete process.env.DISCORD_CLIENT_SECRET;
delete process.env.TELEGRAM_CLIENT_ID;
delete process.env.TELEGRAM_CLIENT_SECRET;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));

it('starts without the credentials of Discord and Telegram and offers neither', async () => {
	const { auth, offeredSignInProviders } = await import('./index');
	expect(offeredSignInProviders).toEqual(['google', 'github']);
	for (const provider of ['discord', 'telegram']) {
		const response = await auth.handler(
			new Request(`${ORIGIN}/api/auth/sign-in/social`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', origin: ORIGIN },
				body: JSON.stringify({ provider, callbackURL: '/account' }),
			}),
		);
		expect(response.status).toBe(404);
	}
});
