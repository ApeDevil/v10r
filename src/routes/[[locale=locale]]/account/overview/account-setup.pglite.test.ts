import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AccountHoldings } from '#lib/account-setup/account-setup.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

Object.assign(process.env, {
	TELEGRAM_BOT_TOKEN: 'test',
	TELEGRAM_BOT_USERNAME: 'test_bot',
	TELEGRAM_WEBHOOK_SECRET: 'test',
	DISCORD_BOT_TOKEN: 'test',
	DISCORD_CLIENT_ID: 'test',
	DISCORD_CLIENT_SECRET: 'test',
});

let close: () => Promise<void>;
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	close = () => client.close();
	return { db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('#lib/server/auth/index.ts', () => ({ passkeysEnabled: true }));
vi.mock('#lib/server/privacy/index.ts', () => ({
	countUserContent: async () => ({ conversations: 0, comments: 0, feedback: 0, palettes: 0 }),
}));
const telegram = vi.hoisted(() => ({ blocked: false }));
vi.stubGlobal('fetch', async () =>
	telegram.blocked
		? Response.json({ ok: false, error_code: 403 }, { status: 403 })
		: Response.json({ ok: true, result: { message_id: 1 } }),
);

const { db } = await import('#lib/server/db/index.ts');
const { actions, load } = await import('./+page.server.ts');
const { default: Page } = await import('./+page.svelte');

const OWNER = makeUser({ id: 'setup-owner' });
const locals = { user: OWNER, session: { id: 'session', userId: OWNER.id }, locale: 'en' };
const url = new URL('https://www.v10r.test/account/overview');

type Overview = { accountSetup: { holdings: AccountHoldings; discordInvitation: string | null } | null };
const overview = () => load({ locals, url, setHeaders: () => {} } as never) as Promise<Overview>;
const page = async () => render(Page, { props: { data: { ...(await overview()), locale: 'en' } as never } }).body;

function act(name: keyof typeof actions, fields: Record<string, string> = {}) {
	const body = new FormData();
	for (const [field, value] of Object.entries(fields)) body.set(field, value);
	return actions[name]({ request: new Request(url, { method: 'POST', body }), locals, url } as never);
}

beforeAll(async () => {
	await db.insert(user).values(OWNER);
});
afterAll(() => {
	vi.unstubAllGlobals();
	return close();
});

describe('the account setup on the overview', () => {
	it('offers the three steps, and no Discord while no server invitation is set', async () => {
		const { accountSetup } = await overview();
		expect(accountSetup?.holdings).toMatchObject({ passkeys: 0, recoveryCodesLeft: 0 });
		expect(accountSetup?.holdings.channels).toMatchObject({ telegram: 'none' });
		expect(accountSetup?.holdings.channels).not.toHaveProperty('discord');
		const html = await page();
		expect(html).toContain('0 of 3 steps done');
		expect(html).not.toMatch(/undefined|\[object Object\]|account_setup_|\{(done|count|channels?)\}/);
	});

	it('fills with an accepted test message and opens again when the bot is blocked', async () => {
		await db.insert(userTelegramAccounts).values({ id: 't', userId: OWNER.id, telegramChatId: 'chat' });
		expect(await page()).toContain('Message on its way');

		expect(await act('sendTest', { channel: 'telegram' })).toEqual({ test: 'accepted' });
		expect(await page()).toContain('1 of 3 steps done');

		telegram.blocked = true;
		expect(await act('sendTest', { channel: 'telegram' })).toEqual({ test: 'refused' });
		const html = await page();
		expect(html).toContain('0 of 3 steps done');
		expect(html).toContain('Message did not arrive');
		expect(html).toContain('You have probably blocked the bot');
	});

	it('sends no test to a channel it does not know', async () => {
		expect(await act('sendTest', { channel: 'email' })).toMatchObject({ status: 400 });
	});

	it('stays away once dismissed, blocks nothing and comes back on request', async () => {
		await act('dismissSetup');
		expect((await overview()).accountSetup).toBeNull();
		const html = await page();
		expect(html).not.toContain('steps done');
		expect(html).toContain('Show account setup');
		expect(html).toContain('href="/account/security"');

		await act('resumeSetup');
		expect((await overview()).accountSetup).not.toBeNull();
		await db.delete(userTelegramAccounts).where(eq(userTelegramAccounts.userId, OWNER.id));
	});
});
