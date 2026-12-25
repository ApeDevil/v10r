import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DELIVERY_SEND_TIMEOUT_MS } from '#lib/server/notifications/config.ts';
import { type OutageServer, startOutageServer } from '#lib/server/test/outage-server.fixture.ts';

const ORIGIN = 'https://www.v10r.test';
const API_KEY = 'outage-mail-key';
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

const { auth } = await import('./index');

const post = (path: string, body: unknown) =>
	auth.handler(
		new Request(`${ORIGIN}/api/auth${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: ORIGIN },
			body: JSON.stringify(body),
		}),
	);
const requestLink = (email: string) => post('/sign-in/magic-link', { email, callbackURL: '/account' });
const requestCode = (email: string) => post('/email-otp/send-verification-otp', { email, type: 'sign-in' });
const signsInWith = async (link: string) =>
	(await auth.handler(new Request(link))).headers
		.getSetCookie()
		.some((cookie) => /session_token=[^;]+/.test(cookie) && !/Max-Age=0/i.test(cookie));

const realFetch = globalThis.fetch;
let provider: OutageServer;
let sentMail: Array<{ to: string[]; html: string }>;
let limits: Array<{ ms: number; expire: () => void }>;
let logged: ReturnType<typeof vi.spyOn>[];
let email: string;

const latestLink = () => sentMail.at(-1)?.html.match(/href="([^"]+)"/)?.[1] as string;

async function untilProviderHolds(answer: Promise<Response>): Promise<() => Promise<Response>> {
	await vi.waitFor(() => expect(provider.arrivals).toHaveLength(1));
	return () => {
		for (const limit of limits) limit.expire();
		return answer;
	};
}

beforeEach(async () => {
	email = `${crypto.randomUUID()}@example.test`;
	sentMail = [];
	limits = [];
	provider = await startOutageServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'application/json' }).end('{"id":"mail-1"}');
	});
	vi.stubEnv('RESEND_API_KEY', API_KEY);
	vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
		sentMail.push(JSON.parse(String(init.body)));
		return realFetch(`${provider.origin}/emails`, init);
	});
	vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
		const limit = new AbortController();
		limits.push({ ms, expire: () => limit.abort(new DOMException('timed out', 'TimeoutError')) });
		return limit.signal;
	});
	logged = (['error', 'warn', 'info', 'log'] as const).map((level) =>
		vi.spyOn(console, level).mockImplementation(() => {}),
	);
});

afterEach(async () => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	await provider.close();
});

describe('a sign-in email whose provider stalls', () => {
	it.each([
		['link', requestLink, 500],
		['code', requestCode, 200],
	] as const)('ends the %s request at the provider send limit, after one send', async (_, request, status) => {
		provider.fail('silent');
		const cutOff = await untilProviderHolds(request(email));
		expect(limits.map(({ ms }) => ms)).toEqual([DELIVERY_SEND_TIMEOUT_MS]);

		expect((await cutOff()).status).toBe(status);
		expect(provider.arrivals).toHaveLength(1);
	});

	it('works again on the next request once the provider answers', async () => {
		provider.fail('silent');
		await (await untilProviderHolds(requestLink(email)))();

		provider.recover();
		expect((await requestLink(email)).status).toBe(200);
		expect(provider.arrivals).toHaveLength(2);
		expect(await signsInWith(latestLink())).toBe(true);
	});

	it('names neither the address, the link nor the key in its answer or the log', async () => {
		provider.fail('silent');
		const answer = await (await untilProviderHolds(requestLink(email)))();
		const token = new URL(latestLink()).searchParams.get('token') as string;
		const log = inspect(
			logged.flatMap((level) => level.mock.calls),
			{ depth: null },
		);

		expect(log).toContain('TimeoutError');
		for (const secret of [email, token, API_KEY])
			expect(`${await answer.clone().text()}\n${log}`).not.toContain(secret);
	});
});

describe('a sign-in email whose provider answers late', () => {
	it('is not sent a second time, and the link it delivered still signs in', async () => {
		let answerLate = () => {};
		await provider.close();
		provider = await startOutageServer((_request, response) => {
			answerLate = () => response.writeHead(200).end('{"id":"mail-1"}');
		});
		const cutOff = await untilProviderHolds(requestLink(email));
		expect((await cutOff()).status).toBe(500);
		answerLate();

		expect(provider.arrivals).toHaveLength(1);
		expect(await signsInWith(latestLink())).toBe(true);
	});
});

describe('a sign-in email whose provider accepts it', () => {
	it.each(['none', 'stalled-body'] as const)('succeeds after one send (%s)', async (mode) => {
		provider.fail(mode);
		expect((await requestLink(email)).status).toBe(200);
		expect(sentMail.map(({ to }) => to)).toEqual([[email]]);
		expect(provider.arrivals).toHaveLength(1);
		expect(await signsInWith(latestLink())).toBe(true);
	});
});
