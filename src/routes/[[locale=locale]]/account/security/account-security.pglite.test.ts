import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthBrowser } from '#lib/server/auth/auth-browser.fixtures.ts';
import { STEPUP_TTL, WAY_IN_CHANGE_LIMIT } from '#lib/server/auth/config.ts';
import { newSoftwareAuthenticator } from '#lib/server/auth/software-authenticator.fixtures.ts';

const ORIGIN = 'https://www.v10r.test';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.GITHUB_CLIENT_ID ||= 'test';
process.env.GITHUB_CLIENT_SECRET ||= 'test';
process.env.GOOGLE_CLIENT_ID ||= 'test';
process.env.GOOGLE_CLIENT_SECRET ||= 'test';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));
vi.mock('#lib/server/privacy/index.ts', () => ({ maskIp: (ip: string) => ip }));
const mail = vi.hoisted(() => ({ codes: [] as string[], notices: [] as string[] }));
vi.mock('#lib/server/auth/send-auth-email.ts', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => mail.codes.push(code),
	magicLinkTemplate: (url: string) => url,
}));
vi.mock('#lib/server/notifications/index.ts', () => ({
	sendNotification: async ({ messageKey }: { messageKey: string }) => {
		mail.notices.push(messageKey);
	},
}));

const { auth } = await import('#lib/server/auth/index.ts');
const { actions, load } = await import('./+page.server.ts');

class Owner extends AuthBrowser {
	constructor() {
		super(auth.handler, ORIGIN, mail.codes);
	}

	private async locals() {
		return { ...(await (await this.get('/get-session?disableCookieCache=true')).json()), locale: 'en' };
	}

	async act(name: keyof typeof actions, fields: Record<string, string> = {}) {
		const body = new FormData();
		for (const [field, value] of Object.entries(fields)) body.set(field, value);
		return actions[name]({
			request: new Request(`${ORIGIN}/account/security`, { method: 'POST', body }),
			locals: { ...(await this.locals()), clientIp: '10.8.0.1' },
			getClientAddress: () => '10.8.0.1',
		} as never);
	}

	async sees() {
		return load({
			locals: await this.locals(),
			url: new URL(`${ORIGIN}/account/security`),
			setHeaders: () => {},
		} as never) as Promise<{
			recoveryCodes: { left: number };
			waysBesidesEmail: number;
			passkeys: { id: string }[];
		}>;
	}
}

let owner: Owner;

beforeEach(async () => {
	mail.notices.length = 0;
	owner = new Owner();
	await owner.signIn(`${crypto.randomUUID()}@example.test`);
});

async function whenTheSignInIsOld<T>(act: () => Promise<T>): Promise<T> {
	vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + (STEPUP_TTL + 1) * 1000 });
	try {
		return await act();
	} finally {
		vi.useRealTimers();
	}
}

describe('the account security page', () => {
	it('gives ten codes after a fresh sign-in, then shows only how many are left', async () => {
		expect((await owner.sees()).waysBesidesEmail).toBe(0);
		const created = (await owner.act('createRecoveryCodes')) as { recoveryCodes: string[] };
		expect(new Set(created.recoveryCodes).size).toBe(10);
		expect(mail.notices).toHaveLength(1);

		const page = await owner.sees();
		expect(page.recoveryCodes.left).toBe(10);
		expect(page.waysBesidesEmail).toBe(1);
		for (const code of created.recoveryCodes) expect(JSON.stringify(page)).not.toContain(code);
	});

	it('refuses codes on an old session', async () => {
		expect(await whenTheSignInIsOld(() => owner.act('createRecoveryCodes'))).toMatchObject({
			status: 403,
			data: { freshSignInRequired: true },
		});
		expect((await owner.sees()).recoveryCodes.left).toBe(0);
	});

	it('refuses to remove the last passkey, even with recovery codes left', async () => {
		await owner.act('createRecoveryCodes');
		const phone = newSoftwareAuthenticator();
		await owner.addPasskey(phone);
		await owner.signInWithPasskey(phone);
		const [{ id }] = (await owner.sees()).passkeys;
		expect(await owner.act('removePasskey', { id })).toMatchObject({ status: 409, data: { problem: 'last-way-in' } });
		await owner.addPasskey(newSoftwareAuthenticator());
		expect(await owner.act('removePasskey', { id })).toEqual({ removed: true });
	});

	it('bounds how often codes are replaced', async () => {
		const answers = [];
		for (let round = 0; round <= WAY_IN_CHANGE_LIMIT.max; round++) answers.push(await owner.act('createRecoveryCodes'));
		expect(answers.at(-2)).toHaveProperty('recoveryCodes');
		expect(answers.at(-1)).toMatchObject({ status: 429, data: { problem: 'too-many' } });
	});
});
