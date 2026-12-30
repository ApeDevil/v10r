import { makeSignature } from 'better-auth/crypto';
import { eq, like } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verification } from '#lib/server/db/schema/auth/_better-auth.ts';
import { twoFactor } from '#lib/server/db/schema/auth/two-factor.ts';
import { AuthBrowser, TOTP_STEP_MS, totpCode } from './auth-browser.fixtures';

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
const mail = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('#lib/server/notifications/index.ts', () => ({ sendNotification: vi.fn(async () => {}) }));
vi.mock('./send-auth-email', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => mail.codes.push(code),
	magicLinkTemplate: (url: string) => url,
}));

const { auth } = await import('./index');
const { db } = await import('#lib/server/db/index.ts');

const STEP_START = Math.ceil(Date.now() / TOTP_STEP_MS) * TOTP_STEP_MS;

let email: string;
let secret: string;
let backupCodes: string[];
let enrolled: AuthBrowser;
let enrolledUserId: string;

const openBrowser = () => new AuthBrowser(auth.handler, ORIGIN, mail.codes);

async function signedInBrowser(address = email): Promise<AuthBrowser> {
	const browser = openBrowser();
	await browser.signIn(address);
	return browser;
}

const passesStepUp = async (browser: AuthBrowser) => (await browser.post('/two-factor/get-totp-uri')).status === 200;

const moveClockBySteps = (steps: number) => vi.setSystemTime(Date.now() + steps * TOTP_STEP_MS);

const spentCodes = () => db.select().from(verification).where(like(verification.identifier, 'totp-code:%'));

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: STEP_START });
	mail.codes.length = 0;
	email = `${crypto.randomUUID()}@example.test`;
	enrolled = openBrowser();
	enrolledUserId = await enrolled.signIn(email);
	({ secret, backupCodes } = await enrolled.startTotpEnrolment());
	expect((await enrolled.verifyTotp(await totpCode(secret))).status).toBe(200);
	moveClockBySteps(10);
});

afterEach(() => {
	vi.useRealTimers();
});

describe('an authenticator code works once', () => {
	it('a second session cannot step up with a code that was already accepted', async () => {
		const [first, second] = [await signedInBrowser(), await signedInBrowser()];
		const code = await totpCode(secret);

		expect((await first.verifyTotp(code)).status).toBe(200);
		const refused = await second.verifyTotp(code);
		expect(refused.status).toBe(401);
		expect(await refused.json()).toMatchObject({ code: 'INVALID_CODE' });
		expect(refused.headers.getSetCookie()).toEqual([]);

		expect(await passesStepUp(first)).toBe(true);
		expect(await passesStepUp(second)).toBe(false);
	});

	it('stays spent until the library itself stops accepting it', async () => {
		const [first, second] = [await signedInBrowser(), await signedInBrowser()];
		const code = await totpCode(secret, 1);

		expect((await first.verifyTotp(code)).status).toBe(200);
		for (let step = 0; step < 4; step++) {
			expect((await second.verifyTotp(code)).status).toBe(401);
			moveClockBySteps(1);
		}
	});

	it('the code that confirmed enrolment cannot step up another session', async () => {
		const account = `${crypto.randomUUID()}@example.test`;
		const owner = await signedInBrowser(account);
		const bystander = await signedInBrowser(account);
		const { secret: ownSecret } = await owner.startTotpEnrolment();
		const code = await totpCode(ownSecret);

		expect((await owner.verifyTotp(code)).status).toBe(200);
		expect((await bystander.verifyTotp(code)).status).toBe(401);
		expect(await passesStepUp(owner)).toBe(true);
	});

	it('one of several simultaneous submissions is accepted', async () => {
		const browsers = await Promise.all(Array.from({ length: 5 }, () => signedInBrowser()));
		const code = await totpCode(secret);
		const statuses = await Promise.all(browsers.map(async (browser) => (await browser.verifyTotp(code)).status));
		expect(statuses.toSorted()).toEqual([200, 401, 401, 401, 401]);
	});
});

describe('a code that cannot be claimed proves nothing', () => {
	it('refuses while the claim cannot be stored', async () => {
		const browser = await signedInBrowser();
		const { internalAdapter } = await auth.$context;
		const storage = vi
			.spyOn(internalAdapter, 'reserveVerificationValue')
			.mockRejectedValueOnce(new Error('storage down'));
		const answer = await browser.verifyTotp(await totpCode(secret)).then(
			(response) => response.status,
			() => 'failed',
		);
		storage.mockRestore();
		expect(answer).not.toBe(200);
		expect(await passesStepUp(browser)).toBe(false);
	});

	it('refuses a pending sign-in, which has no session to claim for', async () => {
		const context = await auth.$context;
		const challenge = crypto.randomUUID();
		const expiresAt = new Date(Date.now() + 60_000);
		await context.internalAdapter.createVerificationValue({ identifier: challenge, value: enrolledUserId, expiresAt });
		await context.internalAdapter.createVerificationValue({
			identifier: `2fa-attempts-${challenge}`,
			value: '0',
			expiresAt,
		});
		const browser = openBrowser();
		const signature = await makeSignature(challenge, context.secret);
		browser.jar.set(context.createAuthCookie('two_factor').name, encodeURIComponent(`${challenge}.${signature}`));

		expect((await browser.verifyTotp(await totpCode(secret))).status).toBe(401);
		expect((await browser.verifyBackupCode(backupCodes[0])).status).toBe(200);
	});
});

describe('spending a code leaves every other proof usable', () => {
	it('the next code of the same account is accepted', async () => {
		const browser = await signedInBrowser();
		expect((await browser.verifyTotp(await totpCode(secret))).status).toBe(200);
		moveClockBySteps(1);
		expect((await browser.verifyTotp(await totpCode(secret))).status).toBe(200);
	});

	it('another account showing the same code is not affected', async () => {
		const neighbour = await signedInBrowser(`${crypto.randomUUID()}@example.test`);
		await neighbour.startTotpEnrolment();
		const [{ secret: storedSecret }] = await db.select().from(twoFactor).where(eq(twoFactor.userId, enrolledUserId));
		await db.update(twoFactor).set({ secret: storedSecret }).where(eq(twoFactor.verified, false));

		const code = await totpCode(secret);
		expect((await enrolled.verifyTotp(code)).status).toBe(200);
		expect((await neighbour.verifyTotp(code)).status).toBe(200);
	});

	it('a code refused for being early is accepted once its time comes', async () => {
		const browser = await signedInBrowser();
		const early = await totpCode(secret, 2);
		expect((await browser.verifyTotp(early)).status).toBe(401);
		moveClockBySteps(1);
		expect((await browser.verifyTotp(early)).status).toBe(200);
	});

	it('wrong codes leave nothing behind', async () => {
		const browser = await signedInBrowser();
		const before = (await spentCodes()).length;
		expect((await browser.verifyTotp(await totpCode(secret, 50))).status).toBe(401);
		expect((await browser.verifyTotp('not a code')).status).toBe(401);
		expect(await spentCodes()).toHaveLength(before);
	});

	it('a backup code recovers right after a reused code was refused', async () => {
		const browser = await signedInBrowser();
		const code = await totpCode(secret);
		await enrolled.verifyTotp(code);
		expect((await browser.verifyTotp(code)).status).toBe(401);
		expect((await browser.verifyBackupCode(backupCodes[0])).status).toBe(200);
		expect(await passesStepUp(browser)).toBe(true);
	});

	it('a request without a session spends nothing', async () => {
		const code = await totpCode(secret);
		expect((await openBrowser().verifyTotp(code)).status).toBe(401);
		expect((await (await signedInBrowser()).verifyTotp(code)).status).toBe(200);
	});
});

describe('what the installed library does itself', () => {
	it.each([
		[-2, 401],
		[-1, 200],
		[0, 200],
		[1, 200],
		[2, 401],
	])('answers a code %i steps away with %i', async (offset, status) => {
		const browser = await signedInBrowser();
		expect((await browser.verifyTotp(await totpCode(secret, offset))).status).toBe(status);
	});

	it('a backup code works once, also when sent several times at the same moment', async () => {
		const browsers = await Promise.all(Array.from({ length: 5 }, () => signedInBrowser()));
		const statuses = await Promise.all(
			browsers.map(async (browser) => (await browser.verifyBackupCode(backupCodes[0])).status),
		);
		expect(statuses.filter((status) => status === 200)).toHaveLength(1);
		expect((await browsers[0].verifyBackupCode(backupCodes[0])).status).toBe(401);
		expect((await browsers[0].verifyBackupCode(backupCodes[1])).status).toBe(200);
	});

	it('an emailed sign-in code works once', async () => {
		const browser = openBrowser();
		await browser.signIn(email);
		const reuse = await openBrowser().post('/sign-in/email-otp', { email, otp: mail.codes.at(-1) });
		expect(reuse.status).not.toBe(200);
	});
});
