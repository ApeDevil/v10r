import { beforeEach, describe, expect, it, vi } from 'vitest';

const chat = vi.hoisted(() => ({
	linkDiscordAccount: vi.fn(async () => ({ status: 'linked' })),
	sendChannelTest: vi.fn(async () => 'accepted'),
}));
vi.mock('#lib/server/notifications/index.ts', () => chat);
vi.mock('#lib/server/auth/index.ts', () => ({ siteUrl: 'https://www.v10r.test' }));
vi.mock('$app/env/private', async () => (await import('#lib/server/test/env-mock.ts')).envModule(() => 'test'));
vi.stubGlobal('fetch', async () => Response.json({ access_token: 'token', id: 'dm', username: 'someone' }));

const { discordOAuthState } = await import('#lib/server/notifications/config.ts');
const { load } = await import('./+page.server.ts');

async function returnTo(state: string, query = `code=code&state=${state}`) {
	const refusal = await Promise.resolve(
		load({
			url: new URL(`https://www.v10r.test/callback?${query}`),
			locals: { user: { id: 'usr' } },
			cookies: { get: () => state, delete: () => {} },
		} as never),
	).catch((thrown) => thrown);
	return refusal.location;
}

beforeEach(() => vi.clearAllMocks());

describe('coming back from Discord', () => {
	it.each([
		['setup', '/account/overview'],
		['settings', '/account/notifications/settings'],
	] as const)('returns to the page that linking started on: %s', async (from, page) => {
		expect(await returnTo(discordOAuthState(from))).toBe(`${page}?success=discord_connected`);
		expect(chat.sendChannelTest).toHaveBeenCalledWith('usr', 'discord');
	});

	it('says that Discord refused the test message', async () => {
		chat.sendChannelTest.mockResolvedValueOnce('refused');
		expect(await returnTo(discordOAuthState('setup'))).toBe('/account/overview?error=discord_unreached');
	});

	it('sends nothing when the account could not be linked or the person said no', async () => {
		chat.linkDiscordAccount.mockResolvedValueOnce({ status: 'account_taken' });
		const state = discordOAuthState('setup');
		expect(await returnTo(state)).toBe('/account/overview?error=discord_account_taken');
		expect(await returnTo(state, `error=access_denied&state=${state}`)).toBe('/account/overview?error=discord_denied');
		expect(chat.sendChannelTest).not.toHaveBeenCalled();
	});

	it('never leaves the site, whatever the state says', async () => {
		expect(await returnTo('https://evil.test')).toBe('/account/notifications/settings?success=discord_connected');
	});
});
