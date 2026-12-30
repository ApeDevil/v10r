import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthBrowser } from '#lib/server/auth/auth-browser.fixtures.ts';
import { newSoftwareAuthenticator } from '#lib/server/auth/software-authenticator.fixtures.ts';
import { accountRecoveryCode, passkey, session, user } from '#lib/server/db/schema/auth/index.ts';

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
const mail = vi.hoisted(() => ({ codes: [] as string[], links: [] as string[], notices: [] as string[] }));
vi.mock('#lib/server/auth/send-auth-email.ts', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => mail.codes.push(code),
	magicLinkTemplate: (url: string) => mail.links.push(url),
}));
vi.mock('#lib/server/notifications/index.ts', () => ({
	sendNotification: async ({ messageKey }: { messageKey: string }) => {
		mail.notices.push(messageKey);
	},
}));

const { auth } = await import('#lib/server/auth/index.ts');
const { db } = await import('#lib/server/db/index.ts');
const { replaceAccountRecoveryCodes, accountRecoveryCodeSummary } = await import(
	'#lib/server/auth/account-recovery-codes.ts'
);
const { actions, load } = await import('./+page.server.ts');

let visitors = 0;

class Visitor extends AuthBrowser {
	private readonly ip = `10.7.${Math.floor(++visitors / 250)}.${visitors % 250}`;

	constructor() {
		super(auth.handler, ORIGIN, mail.codes);
	}

	async enter(code: string) {
		const headers = this.headers();
		headers.delete('content-type');
		const body = new FormData();
		body.set('code', code);
		const event = {
			request: new Request(`${ORIGIN}/auth/recovery`, { method: 'POST', headers, body }),
			locals: { clientIp: this.ip },
			getClientAddress: () => this.ip,
			cookies: { set: (name: string, value: string) => this.jar.set(name, encodeURIComponent(value)) },
		};
		try {
			return await actions.default(event as never);
		} catch (thrown) {
			return thrown;
		}
	}

	async signedInAs(): Promise<{ user: { id: string; email: string }; session: { id: string } } | null> {
		return (await this.get('/get-session?disableCookieCache=true')).json();
	}

	async seesOnThePage() {
		const signedIn = await this.signedInAs();
		return load({
			locals: { ...signedIn, locale: 'en' },
			url: new URL(`${ORIGIN}/auth/recovery`),
			setHeaders: () => {},
		} as never) as Promise<{ recovered: { email: string; codesLeft: number } | null }>;
	}
}

const GOT_IN = { status: 303, location: '/auth/recovery' };
const REFUSED = { status: 400, data: { problem: 'refused' } };
const UNKNOWN_CODE = 'AAAAA-BBBBB-CCCCC-DDDDD';

let email: string;
let userId: string;
let codes: string[];
let elsewhere: Visitor;

beforeEach(async () => {
	email = `${crypto.randomUUID()}@example.test`;
	elsewhere = new Visitor();
	userId = await elsewhere.signIn(email);
	codes = await replaceAccountRecoveryCodes(userId);
	mail.codes.length = 0;
	mail.links.length = 0;
	mail.notices.length = 0;
});

describe('getting back in without email', () => {
	it('signs in with a recovery code, adds a new passkey and signs in with it, with no sign-in email', async () => {
		const locked = new Visitor();
		expect(await locked.enter(codes[0])).toMatchObject(GOT_IN);
		expect((await locked.signedInAs())?.user.id).toBe(userId);
		expect((await locked.seesOnThePage()).recovered).toMatchObject({ email, codesLeft: 9 });

		const phone = newSoftwareAuthenticator();
		expect((await locked.addPasskey(phone)).status).toBe(200);

		const later = new Visitor();
		expect((await later.signInWithPasskey(phone)).status).toBe(200);
		expect((await later.signedInAs())?.user.id).toBe(userId);
		expect([...mail.codes, ...mail.links]).toEqual([]);
	});

	it('replaces a lost passkey', async () => {
		const lost = newSoftwareAuthenticator();
		expect((await elsewhere.addPasskey(lost)).status).toBe(200);
		const locked = new Visitor();
		await locked.enter(codes[0]);
		expect((await locked.addPasskey(newSoftwareAuthenticator())).status).toBe(200);
		expect(await db.select().from(passkey).where(eq(passkey.userId, userId))).toHaveLength(2);
	});

	it('lets someone who lost the phone with the authenticator app turn it off', async () => {
		await elsewhere.enrolTotp();
		const locked = new Visitor();
		await locked.enter(codes[0]);
		expect((await locked.post('/two-factor/disable')).status).toBe(200);
	});

	it("ends the account's other sessions and tells the person", async () => {
		expect(await elsewhere.signedInAs()).not.toBeNull();
		const locked = new Visitor();
		await locked.enter(codes[0]);
		expect(await elsewhere.signedInAs()).toBeNull();
		expect(await locked.signedInAs()).not.toBeNull();
		expect(mail.notices).toEqual(['notif_security_recovery_code_used']);
	});

	it('reads a code typed in small letters, without dashes, with O and l for 0 and 1', async () => {
		const typed = codes[0].toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l');
		expect(await new Visitor().enter(typed)).toMatchObject(GOT_IN);
	});
});

describe('codes that open nothing', () => {
	const bodyOf = (answer: unknown) => JSON.stringify(answer);

	it('answers a used, a replaced, an unknown, a malformed and a banned code alike', async () => {
		await new Visitor().enter(codes[0]);
		const used = await new Visitor().enter(codes[0]);
		const [, replaced] = codes;
		const [current] = await replaceAccountRecoveryCodes(userId);
		const old = await new Visitor().enter(replaced);
		const unknown = await new Visitor().enter(UNKNOWN_CODE);
		const malformed = await new Visitor().enter('not a code');
		await db.update(user).set({ banned: true }).where(eq(user.id, userId));
		const banned = await new Visitor().enter(current);

		expect(used).toMatchObject(REFUSED);
		for (const answer of [old, unknown, malformed, banned]) expect(bodyOf(answer)).toBe(bodyOf(used));
	});

	it('a banned account stays refused, gets no session and keeps its codes', async () => {
		await db.update(user).set({ banned: true }).where(eq(user.id, userId));
		await db.delete(session).where(eq(session.userId, userId));
		const locked = new Visitor();
		expect(await locked.enter(codes[0])).toMatchObject(REFUSED);
		expect(await locked.signedInAs()).toBeNull();
		expect(await db.select().from(session).where(eq(session.userId, userId))).toEqual([]);
		expect((await accountRecoveryCodeSummary(userId)).left).toBe(10);
	});

	it('two simultaneous uses of one code let one person in and leave one session', async () => {
		const [one, two] = [new Visitor(), new Visitor()];
		const answers = await Promise.all([one.enter(codes[0]), two.enter(codes[0])]);
		expect(answers.filter((answer) => (answer as { status: number }).status === 303)).toHaveLength(1);
		expect(answers.find((answer) => (answer as { status: number }).status !== 303)).toMatchObject(REFUSED);
		const signedIn = [await one.signedInAs(), await two.signedInAs()].filter(Boolean);
		expect(signedIn).toHaveLength(1);
		expect(await db.select().from(session).where(eq(session.userId, userId))).toHaveLength(1);
		expect((await accountRecoveryCodeSummary(userId)).left).toBe(9);
	});

	it('limits attempts per address, a right code included', async () => {
		const guesser = new Visitor();
		for (let attempt = 0; attempt < 5; attempt++) expect(await guesser.enter(UNKNOWN_CODE)).toMatchObject(REFUSED);
		expect(await guesser.enter(codes[0])).toMatchObject({ status: 429, data: { problem: 'too-many' } });
		expect(await new Visitor().enter(codes[0])).toMatchObject(GOT_IN);
	});
});

describe('the codes themselves', () => {
	it('are ten different ones of a hundred random bits, and only a keyed digest is stored', async () => {
		expect(new Set(codes).size).toBe(10);
		for (const code of codes) expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
		const stored = JSON.stringify(
			await db.select().from(accountRecoveryCode).where(eq(accountRecoveryCode.userId, userId)),
		);
		for (const code of codes) {
			expect(stored).not.toContain(code);
			expect(stored).not.toContain(code.replaceAll('-', ''));
		}
	});
});
