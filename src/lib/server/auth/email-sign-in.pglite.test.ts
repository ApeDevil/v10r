import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { EMAIL_OTP_EXPIRES_IN, EMAIL_OTP_MAX_ATTEMPTS, MAGIC_LINK_EXPIRES_IN } from './config';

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
const mail = vi.hoisted(() => ({ codes: [] as string[], links: [] as string[], down: false }));
vi.mock('./send-auth-email', () => ({
	sendAuthEmail: vi.fn(async () => {
		if (mail.down) throw new Error('mail provider down');
	}),
	otpTemplate: (code: string) => mail.codes.push(code),
	magicLinkTemplate: (url: string) => mail.links.push(url),
	factorChangeTemplate: (label: string) => label,
}));

const { auth } = await import('./index');
const { db } = await import('#lib/server/db/index.ts');

const post = (path: string, body: unknown) =>
	auth.handler(
		new Request(`${ORIGIN}/api/auth${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: ORIGIN },
			body: JSON.stringify(body),
		}),
	);
const requestCode = (email: string) => post('/email-otp/send-verification-otp', { email, type: 'sign-in' });
const enterCode = (email: string, otp: string) => post('/sign-in/email-otp', { email, otp });
const requestLink = (email: string) => post('/sign-in/magic-link', { email, callbackURL: '/account' });
const openLink = (url: string) => auth.handler(new Request(url));

const signsIn = (response: Response) =>
	response.headers.getSetCookie().some((cookie) => /session_token=[^;]+/.test(cookie) && !/Max-Age=0/i.test(cookie));
const latest = (sent: string[]) => sent.at(-1) as string;
const otherThan = (code: string) => (code === '000000' ? '111111' : '000000');

let email: string;
beforeEach(() => {
	email = `${crypto.randomUUID()}@example.test`;
	mail.codes.length = 0;
	mail.links.length = 0;
	mail.down = false;
});
afterEach(() => {
	vi.useRealTimers();
});

describe('email code', () => {
	it('signs in once and is spent', async () => {
		await requestCode(email);
		const code = latest(mail.codes);
		expect(signsIn(await enterCode(email, code))).toBe(true);
		const replay = await enterCode(email, code);
		expect(replay.status).toBe(400);
		expect(signsIn(replay)).toBe(false);
	});

	it('dies after the allowed wrong guesses, the right code included', async () => {
		await requestCode(email);
		const code = latest(mail.codes);
		for (let guess = 0; guess < EMAIL_OTP_MAX_ATTEMPTS; guess++) {
			expect((await enterCode(email, otherThan(code))).ok).toBe(false);
		}
		const late = await enterCode(email, code);
		expect(late.ok).toBe(false);
		expect(signsIn(late)).toBe(false);
	});

	it('expires', async () => {
		await requestCode(email);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + EMAIL_OTP_EXPIRES_IN * 1000 + 1000 });
		const late = await enterCode(email, latest(mail.codes));
		expect(late.status).toBe(400);
		expect(signsIn(late)).toBe(false);
	});

	it('belongs to the address it was sent to', async () => {
		await requestCode(email);
		const other = await enterCode(`other-${email}`, latest(mail.codes));
		expect(other.ok).toBe(false);
	});
});

describe('magic link', () => {
	it('signs in once and is spent', async () => {
		await requestLink(email);
		const link = latest(mail.links);
		expect(signsIn(await openLink(link))).toBe(true);
		const replay = await openLink(link);
		expect(signsIn(replay)).toBe(false);
		expect(replay.headers.get('location')).toContain('error=');
	});

	it('expires', async () => {
		await requestLink(email);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + MAGIC_LINK_EXPIRES_IN * 1000 + 1000 });
		expect(signsIn(await openLink(latest(mail.links)))).toBe(false);
	});
});

describe('the answer to a sign-in request', () => {
	it.each([
		['code', requestCode],
		['link', requestLink],
	])('is the same for a known and an unknown address (%s)', async (_method, request) => {
		await requestCode(email);
		await enterCode(email, latest(mail.codes));

		const known = await request(email);
		const unknown = await request(`unknown-${email}`);
		expect(unknown.status).toBe(known.status);
		expect(await unknown.text()).toBe(await known.text());
	});

	it('is one message per request: a code and a link are separate emails', async () => {
		await requestCode(email);
		expect([mail.codes.length, mail.links.length]).toEqual([1, 0]);
		await requestLink(email);
		expect([mail.codes.length, mail.links.length]).toEqual([1, 1]);
	});
});

describe('a mail provider that is down', () => {
	it('fails a link request, but answers a code request as if the code was sent', async () => {
		mail.down = true;
		expect((await requestLink(email)).status).toBe(500);
		expect((await requestCode(email)).status).toBe(200);
	});
});

describe('a banned account', () => {
	it('gets no session from a valid code or link', async () => {
		await requestCode(email);
		await enterCode(email, latest(mail.codes));
		await db.update(user).set({ banned: true }).where(eq(user.email, email));

		await requestCode(email);
		const byCode = await enterCode(email, latest(mail.codes));
		expect(byCode.status).toBe(403);
		expect(signsIn(byCode)).toBe(false);
		await requestLink(email);
		expect(signsIn(await openLink(latest(mail.links)))).toBe(false);
	});
});
