import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthBrowser, totpCode } from './auth-browser.fixtures';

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
const mail = vi.hoisted(() => ({ codes: [] as string[], notices: [] as string[] }));
vi.mock('./send-auth-email', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => mail.codes.push(code),
	magicLinkTemplate: (url: string) => url,
	factorChangeTemplate: (label: string) => mail.notices.push(label),
}));

const { auth } = await import('./index');

const openBrowser = () => new AuthBrowser(auth.handler, ORIGIN, mail.codes);

const FACTOR_SECRETS_AND_CHANGES = [
	'/two-factor/get-totp-uri',
	'/two-factor/disable',
	'/two-factor/generate-backup-codes',
	'/passkey/verify-registration',
	'/link-social',
	'/two-factor/enable',
];
const BODIES: Record<string, unknown> = {
	'/passkey/verify-registration': { response: {} },
	'/link-social': { provider: 'github', callbackURL: '/account/security' },
	'/two-factor/enable': { method: 'totp' },
};

let email: string;
beforeEach(() => {
	email = `${crypto.randomUUID()}@example.test`;
	mail.codes.length = 0;
	mail.notices.length = 0;
});

describe('a session alone cannot read or change the factors of an enrolled account', () => {
	it.each(FACTOR_SECRETS_AND_CHANGES)('%s asks a session without a fresh proof to step up', async (path) => {
		const enrolled = openBrowser();
		await enrolled.signIn(email);
		await enrolled.enrolTotp();

		const bystander = openBrowser();
		await bystander.signIn(email);
		const refused = await bystander.post(path, BODIES[path] ?? {});
		expect(refused.status).toBe(403);
		const body = await refused.text();
		expect(JSON.parse(body)).toMatchObject({ code: 'STEP_UP_REQUIRED' });
		expect(body).not.toContain('otpauth');
	});

	it('opens the gate only for the session that verified the factor', async () => {
		const enrolled = openBrowser();
		await enrolled.signIn(email);
		const secret = await enrolled.enrolTotp();
		const phone = openBrowser();
		await phone.signIn(email);
		const laptop = openBrowser();
		await laptop.signIn(email);

		expect((await phone.verifyTotp(await totpCode(secret, 1))).status).toBe(200);
		expect((await phone.post('/two-factor/generate-backup-codes')).status).toBe(200);
		expect((await laptop.post('/two-factor/generate-backup-codes')).status).toBe(403);
	});

	it('a wrong code proves nothing', async () => {
		const enrolled = openBrowser();
		await enrolled.signIn(email);
		const secret = await enrolled.enrolTotp();
		const laptop = openBrowser();
		await laptop.signIn(email);
		const right = await totpCode(secret);
		const wrong = right === '000000' ? '111111' : '000000';

		expect((await laptop.verifyTotp(wrong)).status).toBe(401);
		expect((await laptop.post('/two-factor/disable')).status).toBe(403);
	});

	it('an enrolled secret cannot be replaced by enrolling again, even with a fresh proof', async () => {
		const enrolled = openBrowser();
		await enrolled.signIn(email);
		await enrolled.enrolTotp();
		expect((await enrolled.post('/two-factor/enable', { method: 'totp' })).status).toBe(400);
	});
});
