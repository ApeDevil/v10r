import { beforeEach, describe, expect, it, vi } from 'vitest';
import { passkey } from '#lib/server/db/schema/auth/passkey.ts';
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
const { db } = await import('#lib/server/db/index.ts');

const openBrowser = () => new AuthBrowser(auth.handler, ORIGIN, mail.codes);

const FACTOR_SECRETS_AND_CHANGES = [
	'/two-factor/get-totp-uri',
	'/two-factor/disable',
	'/two-factor/generate-backup-codes',
	'/passkey/verify-registration',
];
const passkeyAttestation = { response: {} };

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
		const refused = await bystander.post(path, path.startsWith('/passkey') ? passkeyAttestation : {});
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

	it('an enrolled secret cannot be replaced by enrolling again', async () => {
		const enrolled = openBrowser();
		await enrolled.signIn(email);
		await enrolled.enrolTotp();
		const bystander = openBrowser();
		await bystander.signIn(email);
		expect((await bystander.post('/two-factor/enable', { method: 'totp' })).status).toBe(400);
	});
});

describe('passkey registration', () => {
	it('needs no step-up for the first factor and needs one once a passkey exists', async () => {
		const browser = openBrowser();
		const userId = await browser.signIn(email);
		const first = await browser.post('/passkey/verify-registration', passkeyAttestation);
		expect(first.status).toBe(400);
		expect(await first.json()).toMatchObject({ code: 'CHALLENGE_NOT_FOUND' });

		await db.insert(passkey).values({
			id: `psk_${userId}`,
			userId,
			publicKey: 'public-key',
			credentialID: `credential-${userId}`,
			counter: 0,
			deviceType: 'singleDevice',
			backedUp: false,
		});
		const second = await browser.post('/passkey/verify-registration', passkeyAttestation);
		expect(second.status).toBe(403);
		expect(await second.json()).toMatchObject({ code: 'STEP_UP_REQUIRED' });
	});
});
