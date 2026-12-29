import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => ({
	TRANSCRIPTION_CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef' as string | undefined,
	TRANSCRIPTION_CLOUDFLARE_TOKEN: 'token' as string | undefined,
	TRANSCRIPTION_CLOUDFLARE_PLAN: 'workers-free' as string | undefined,
}));
vi.mock('$app/env/private', async (original) => ({ ...(await original<Record<string, unknown>>()), ...settings }));
const shared = vi.hoisted(() => ({ ledger: null as unknown }));
vi.mock('#lib/server/http/allowance-ledger.ts', async (original) => ({
	...(await original<Record<string, unknown>>()),
	defaultAllowanceLedger: () => shared.ledger,
}));

const { memoryAllowanceLedger } = await import('#lib/server/http/allowance-ledger.ts');
const { transcriptionAccount, transcriptionOffered } = await import('#lib/server/http/transcription.ts');
const { TRANSCRIPTION_BOUNDS } = await import('#lib/server/transcription/index.ts');
const { POST } = await import('./+server');

type PostEvent = Parameters<typeof POST>[0];
const CONFIGURED = { accountId: '0123456789abcdef0123456789abcdef', token: 'token', plan: 'workers-free' };
const asked = vi.fn();

const post = ({ userId = 'ada' as string | null, language = 'en-US', body = new Uint8Array(4) } = {}) =>
	POST({
		request: new Request('https://www.v10r.dev/api/transcription', { method: 'POST', body }),
		url: new URL(`https://www.v10r.dev/api/transcription?language=${language}`),
		locals: { user: userId ? { id: userId } : null, session: userId ? { id: 's' } : null },
	} as unknown as PostEvent) as Promise<Response>;

const codeOf = async (response: Response) => [response.status, (await response.json()).error?.code];

beforeEach(() => {
	shared.ledger = memoryAllowanceLedger();
	asked.mockReset().mockImplementation(async () => Response.json({ result: { text: ' Hello there. ' } }));
	vi.stubGlobal('fetch', asked);
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('POST /api/transcription', () => {
	it('answers a recording with its text, asking Workers AI once and following no redirect', async () => {
		const response = await post();
		expect(response.status).toBe(200);
		expect((await response.json()).data).toEqual({ transcript: 'Hello there.' });
		expect(asked).toHaveBeenCalledTimes(1);
		expect(asked.mock.calls[0][1]).toMatchObject({ method: 'POST', redirect: 'error' });
	});

	it('refuses a visitor who is not signed in', async () => {
		expect((await post({ userId: null })).status).toBe(401);
		expect(asked).not.toHaveBeenCalled();
	});

	it.each([
		['an unknown language', { language: 'xx' }, 400, 'invalid_language'],
		['an empty recording', { body: new Uint8Array(0) }, 400, 'invalid_recording'],
		['half a sample', { body: new Uint8Array(3) }, 400, 'invalid_recording'],
		['more than a minute', { body: new Uint8Array(TRANSCRIPTION_BOUNDS.uploadBytes + 2) }, 413, 'recording_too_long'],
	])('refuses %s before anything is asked', async (_case, recording, status, code) => {
		expect(await codeOf(await post(recording))).toEqual([status, code]);
		expect(asked).not.toHaveBeenCalled();
	});

	it('says when a person is too fast, and for how long', async () => {
		for (let i = 0; i < TRANSCRIPTION_BOUNDS.perPersonPerMinute; i++) await post();
		const refused = await post();
		expect(Number(refused.headers.get('Retry-After'))).toBeGreaterThan(0);
		expect(await codeOf(refused)).toEqual([429, 'rate_limited']);
	});

	it.each([
		['person-day', 'person_limit'],
		['site-day', 'site_limit'],
	])('names a used-up %s', async (exhausted, code) => {
		shared.ledger = { charge: async () => ({ charged: false, exhausted, resetAt: Date.now() + 1000 }) };
		expect(await codeOf(await post())).toEqual([429, code]);
		expect(asked).not.toHaveBeenCalled();
	});

	it.each([
		['there is no shared counter', null],
		['the counter fails', { charge: () => Promise.reject(new Error('down')) }],
	])('refuses when %s', async (_case, ledger) => {
		shared.ledger = ledger;
		expect(await codeOf(await post())).toEqual([503, 'not_counted']);
		expect(asked).not.toHaveBeenCalled();
	});

	it('refuses when the counter does not answer in time', async () => {
		vi.useFakeTimers();
		shared.ledger = { charge: () => new Promise(() => {}) };
		const refused = post();
		await vi.advanceTimersByTimeAsync(TRANSCRIPTION_BOUNDS.countWaitMs + 1);
		vi.useRealTimers();
		expect(await codeOf(await refused)).toEqual([503, 'not_counted']);
		expect(asked).not.toHaveBeenCalled();
	});

	it('reports an exhausted allowance once and then stops asking', async () => {
		asked.mockImplementation(async () => Response.json({ errors: [{ code: 3036 }] }, { status: 429 }));
		expect(await codeOf(await post())).toEqual([429, 'site_limit']);
		expect(await codeOf(await post({ userId: 'grace' }))).toEqual([429, 'site_limit']);
		expect(asked).toHaveBeenCalledTimes(1);
	});

	it('reports a failure of Workers AI as its own', async () => {
		asked.mockRejectedValue(new Error('unreachable'));
		expect(await codeOf(await post())).toEqual([502, 'transcription_failed']);
	});
});

describe('the settings', () => {
	it('offer transcription only when all three are there and the plan is the free one', () => {
		expect(transcriptionOffered(CONFIGURED)).toBe(true);
		for (const missing of [
			{ accountId: undefined },
			{ accountId: '../other' },
			{ token: undefined },
			{ token: '' },
			{ plan: undefined },
			{ plan: 'workers-paid' },
		])
			expect(transcriptionAccount({ ...CONFIGURED, ...missing }), JSON.stringify(missing)).toBeNull();
	});

	it('leave the endpoint closed when they are missing', async () => {
		vi.resetModules();
		vi.doMock('$app/env/private', async (original) => ({
			...(await original<Record<string, unknown>>()),
			...settings,
			TRANSCRIPTION_CLOUDFLARE_TOKEN: undefined,
		}));
		const { POST: closed } = await import('./+server');
		const response = (await closed({
			request: new Request('https://www.v10r.dev/api/transcription', { method: 'POST', body: new Uint8Array(4) }),
			url: new URL('https://www.v10r.dev/api/transcription?language=en-US'),
			locals: { user: { id: 'ada' }, session: { id: 's' } },
		} as unknown as PostEvent)) as Response;
		expect(await codeOf(response)).toEqual([503, 'not_configured']);
		expect(asked).not.toHaveBeenCalled();
	});
});
