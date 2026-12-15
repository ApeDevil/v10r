import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIMULATOR_LISTENER_HEADER, simulatorListenerSecret } from '#lib/server/payments/simulator-listener.ts';

const ORIGIN = 'http://localhost:5174';
const SESSION_COOKIE = 'payments_simulator_session';

type Endpoint = typeof import('./+server');
type Event = Parameters<Endpoint['GET']>[0];

interface Browser {
	jar: Map<string, string>;
	peer: string;
	listener: boolean;
}

interface Reply {
	status: number;
	location?: string;
	body: string;
}

const outbound = vi.fn(() => Promise.reject(new Error('the simulator must not reach the network')));

function browser(peer = '127.0.0.1', listener = true): Browser {
	return { jar: new Map(), peer, listener };
}

function eventFor(
	client: Browser,
	method: 'GET' | 'POST',
	path: string,
	{
		form,
		headers = {},
		origin = ORIGIN,
	}: { form?: Record<string, string>; headers?: Record<string, string>; origin?: string | null } = {},
): Event {
	const url = new URL(path, ORIGIN);
	const requestHeaders = new Headers(headers);
	if (client.listener) requestHeaders.set(SIMULATOR_LISTENER_HEADER, simulatorListenerSecret());
	if (method === 'POST' && origin !== null) requestHeaders.set('origin', origin);
	const request = new Request(url, {
		method,
		headers: requestHeaders,
		body: method === 'POST' ? new URLSearchParams(form ?? {}) : undefined,
	});
	const session = url.pathname.split('/')[2];
	return {
		url,
		request,
		params: { session },
		locals: { clientIp: client.peer },
		cookies: {
			get: (name: string) => client.jar.get(name),
			set: (name: string, value: string) => void client.jar.set(name, value),
		},
	} as unknown as Event;
}

async function call(endpoint: Endpoint, event: Event): Promise<Reply> {
	try {
		const handler = event.request.method === 'POST' ? endpoint.POST : endpoint.GET;
		const response = await handler(event);
		return { status: response.status, body: await response.text() };
	} catch (thrown) {
		if (isRedirect(thrown)) return { status: thrown.status, location: thrown.location, body: '' };
		if (isHttpError(thrown)) return { status: thrown.status, body: thrown.body.message };
		throw thrown;
	}
}

const requestKeyOf = (body: string) => body.match(/name="requestKey" value="([^"]+)"/)?.[1] ?? '';
const statusOf = (body: string) => body.match(/data-testid="attempt-status">([^<]+)</)?.[1];

async function contribute(endpoint: Endpoint, client: Browser, form: Record<string, string> = {}): Promise<Reply> {
	const start = await call(endpoint, eventFor(client, 'GET', '/payments-simulator'));
	return call(
		endpoint,
		eventFor(client, 'POST', '/payments-simulator', {
			form: { cents: '1000', requestKey: requestKeyOf(start.body), ...form },
		}),
	);
}

async function freshEndpoint(): Promise<Endpoint> {
	vi.resetModules();
	return import('./+server');
}

beforeAll(async () => {
	await import('./+server');
}, 180_000);

beforeEach(() => {
	vi.stubGlobal('fetch', outbound);
	vi.stubEnv('PAYMENTS_SURFACE', 'simulator');
	vi.stubEnv('VERCEL', '');
	vi.stubEnv('VERCEL_ENV', '');
	vi.stubEnv('PAYMENTS_SIMULATOR_PEERS', '');
	outbound.mockClear();
});

afterEach(() => {
	expect(outbound).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe('payments simulator endpoint: two independent browsers', () => {
	it('binds every attempt to the browser session that started it', async () => {
		const endpoint = await freshEndpoint();
		const alice = browser();
		const bob = browser();

		const started = await contribute(endpoint, alice);
		expect(started.status).toBe(303);
		const checkout = started.location ?? '';
		expect(checkout).toMatch(/^\/payments-simulator\/sim_cs_/);
		expect(alice.jar.get(SESSION_COOKIE)).toMatch(/^[A-Za-z0-9_-]{43}$/);

		await call(endpoint, eventFor(bob, 'GET', '/payments-simulator'));
		expect(bob.jar.get(SESSION_COOKIE)).not.toBe(alice.jar.get(SESSION_COOKIE));

		expect((await call(endpoint, eventFor(bob, 'GET', checkout))).status).toBe(404);
		for (const intent of ['pay', 'decline', 'cancel', 'redeliver']) {
			expect((await call(endpoint, eventFor(bob, 'POST', checkout, { form: { intent } }))).status).toBe(404);
		}

		const bobStart = await call(endpoint, eventFor(bob, 'GET', '/payments-simulator'));
		expect(bobStart.body).not.toContain(checkout);
		expect(bobStart.body).toContain('None yet');

		const bobRetry = await contribute(endpoint, bob);
		expect(bobRetry.status).toBe(303);
		expect(statusOf((await call(endpoint, eventFor(alice, 'GET', checkout))).body)).toBe('open');

		const aliceStart = await call(endpoint, eventFor(alice, 'GET', '/payments-simulator'));
		expect(aliceStart.body).toContain(checkout);
		expect(aliceStart.body).not.toContain(bobRetry.location);
	});

	it('scopes the request key to the browser, so a copied key never reaches another attempt', async () => {
		const endpoint = await freshEndpoint();
		const alice = browser();
		const bob = browser();
		const aliceForm = await call(endpoint, eventFor(alice, 'GET', '/payments-simulator'));
		const key = requestKeyOf(aliceForm.body);
		const post = (client: Browser) =>
			call(endpoint, eventFor(client, 'POST', '/payments-simulator', { form: { cents: '1000', requestKey: key } }));

		const aliceAttempt = await post(alice);
		await call(endpoint, eventFor(bob, 'GET', '/payments-simulator'));
		const bobAttempt = await post(bob);
		expect(bobAttempt.status).toBe(303);
		expect(bobAttempt.location).not.toBe(aliceAttempt.location);
		expect((await post(alice)).location).toBe(aliceAttempt.location);
	});

	it('expires only the retrying browser’s own earlier attempt', async () => {
		const endpoint = await freshEndpoint();
		const alice = browser();
		const first = (await contribute(endpoint, alice)).location ?? '';
		await call(endpoint, eventFor(alice, 'POST', first, { form: { intent: 'decline' } }));
		const second = (await contribute(endpoint, alice)).location ?? '';
		expect(second).not.toBe(first);
		expect(statusOf((await call(endpoint, eventFor(alice, 'GET', first))).body)).toBe('expired');
		expect(statusOf((await call(endpoint, eventFor(alice, 'GET', second))).body)).toBe('open');
	});

	it('refuses a POST without a session the server issued', async () => {
		const endpoint = await freshEndpoint();
		const forged = browser();
		forged.jar.set(SESSION_COOKIE, 'f'.repeat(43));
		const reply = await call(
			endpoint,
			eventFor(forged, 'POST', '/payments-simulator', { form: { cents: '1000', requestKey: 'k'.repeat(36) } }),
		);
		expect(reply.status).toBe(403);
		expect(
			await call(endpoint, eventFor(browser(), 'POST', '/payments-simulator', { form: { cents: '1000' } })),
		).toMatchObject({
			status: 403,
		});
	});
});

describe('payments simulator endpoint: only this machine', () => {
	it('refuses a loopback request that did not arrive on the simulator listener', async () => {
		const endpoint = await freshEndpoint();
		const mainPort = browser('127.0.0.1', false);
		const reply = await call(endpoint, eventFor(mainPort, 'GET', 'http://localhost:5173/payments-simulator'));
		expect(reply).toMatchObject({ status: 403 });
		expect(reply.body).toContain('not_simulator_listener');
		const post = eventFor(mainPort, 'POST', 'http://localhost:5173/payments-simulator', {
			origin: 'http://localhost:5173',
			form: { cents: '1000' },
		});
		expect(await call(endpoint, post)).toMatchObject({ status: 403 });
	});

	it('refuses a listener stamp the server did not issue', async () => {
		const endpoint = await freshEndpoint();
		const forged = browser('127.0.0.1', false);
		const headers = { [SIMULATOR_LISTENER_HEADER]: 'x'.repeat(43) };
		expect(await call(endpoint, eventFor(forged, 'GET', '/payments-simulator', { headers }))).toMatchObject({
			status: 403,
		});
	});

	it.each([
		['a LAN peer', browser('192.168.77.5'), {}, '/payments-simulator'],
		['a spoofed localhost Host from a LAN peer', browser('::ffff:192.168.77.5'), {}, '/payments-simulator'],
		['a tunnel or proxy', browser('127.0.0.1'), { 'x-forwarded-for': '203.0.113.9' }, '/payments-simulator'],
		['a Cloudflare tunnel', browser('127.0.0.1'), { 'cf-connecting-ip': '203.0.113.9' }, '/payments-simulator'],
	])('refuses %s on GET and POST', async (_case, client, headers, path) => {
		const endpoint = await freshEndpoint();
		expect(await call(endpoint, eventFor(client, 'GET', path, { headers }))).toMatchObject({ status: 403 });
		expect(await call(endpoint, eventFor(client, 'POST', path, { headers, form: { cents: '1000' } }))).toMatchObject({
			status: 403,
		});
	});

	it('refuses a nonlocal Host name such as a LAN address or a tunnel host', async () => {
		const endpoint = await freshEndpoint();
		for (const host of ['http://192.168.77.2:5173', 'https://abc.trycloudflare.com']) {
			const event = eventFor(browser(), 'GET', `${host}/payments-simulator`);
			expect(await call(endpoint, event)).toMatchObject({ status: 403 });
		}
	});

	it('admits a peer the owner lists for an unusual container network', async () => {
		vi.stubEnv('PAYMENTS_SIMULATOR_PEERS', '10.0.2.100');
		const endpoint = await freshEndpoint();
		expect((await call(endpoint, eventFor(browser('10.0.2.100'), 'GET', '/payments-simulator'))).status).toBe(200);
	});
});

describe('payments simulator endpoint: same origin only', () => {
	it.each([
		['another origin', 'http://evil.example'],
		['another local port', 'http://localhost:3000'],
		['an opaque origin', 'null'],
		['a missing origin', null],
	])('refuses a POST from %s', async (_case, origin) => {
		const endpoint = await freshEndpoint();
		const alice = browser();
		const checkout = (await contribute(endpoint, alice)).location ?? '';
		const start = await call(
			endpoint,
			eventFor(alice, 'POST', '/payments-simulator', { origin, form: { cents: '1000', requestKey: 'k'.repeat(36) } }),
		);
		expect(start).toMatchObject({ status: 403, body: 'Cross-site form submissions are forbidden' });
		const pay = await call(endpoint, eventFor(alice, 'POST', checkout, { origin, form: { intent: 'pay' } }));
		expect(pay.status).toBe(403);
		expect(statusOf((await call(endpoint, eventFor(alice, 'GET', checkout))).body)).toBe('open');
	});
});

describe('payments simulator endpoint: attempt limit', () => {
	it('stops a browser at 20 attempts with a 429 and writes nothing more', async () => {
		const endpoint = await freshEndpoint();
		const alice = browser();
		for (let attempt = 0; attempt < 20; attempt += 1) {
			expect((await contribute(endpoint, alice)).status).toBe(303);
		}
		const refused = await contribute(endpoint, alice);
		expect(refused.status).toBe(429);
		expect(refused.body).toContain('This browser reached its attempt allowance');

		expect((await contribute(endpoint, browser())).status).toBe(303);
	});

	it('holds the limit when starts arrive at once: one slot left, six concurrent starts, one attempt', async () => {
		const endpoint = await freshEndpoint();
		const alice = browser();
		for (let attempt = 0; attempt < 19; attempt += 1) {
			expect((await contribute(endpoint, alice)).status).toBe(303);
		}
		const forms = await Promise.all(
			Array.from({ length: 6 }, () => call(endpoint, eventFor(alice, 'GET', '/payments-simulator'))),
		);
		const burst = await Promise.all(
			forms.map((form) =>
				call(
					endpoint,
					eventFor(alice, 'POST', '/payments-simulator', {
						form: { cents: '1000', requestKey: requestKeyOf(form.body) },
					}),
				),
			),
		);
		expect(burst.filter((reply) => reply.status === 303)).toHaveLength(1);
		expect(burst.filter((reply) => reply.status === 429)).toHaveLength(5);
		expect((await contribute(endpoint, alice)).status).toBe(429);
		const admitted = burst.find((reply) => reply.status === 303)?.location ?? '';
		expect(statusOf((await call(endpoint, eventFor(alice, 'GET', admitted))).body)).toBe('open');
	});

	it('keeps a repeated request key idempotent at the limit, even when its copies arrive at once', async () => {
		const endpoint = await freshEndpoint();
		const alice = browser();
		for (let attempt = 0; attempt < 19; attempt += 1) {
			expect((await contribute(endpoint, alice)).status).toBe(303);
		}
		const key = requestKeyOf((await call(endpoint, eventFor(alice, 'GET', '/payments-simulator'))).body);
		const post = () =>
			call(endpoint, eventFor(alice, 'POST', '/payments-simulator', { form: { cents: '1000', requestKey: key } }));
		const copies = await Promise.all([post(), post(), post(), post()]);
		expect(copies.map((reply) => reply.status)).toEqual([303, 303, 303, 303]);
		expect(new Set(copies.map((reply) => reply.location)).size).toBe(1);
		expect((await post()).location).toBe(copies[0]?.location);
		expect((await contribute(endpoint, alice)).status).toBe(429);
	});
});

describe('payments simulator endpoint: closed surfaces', () => {
	it.each([
		['switched off', {}],
		['switched to anything but simulator', { PAYMENTS_SURFACE: 'stripe' }],
		['on a Vercel deployment', { VERCEL: '1' }],
		['in a production environment', { VERCEL_ENV: 'production' }],
		['in a preview environment', { VERCEL_ENV: 'preview' }],
	])('answers 404 when %s', async (_case, environment: Record<string, string>) => {
		vi.stubEnv('PAYMENTS_SURFACE', environment.PAYMENTS_SURFACE ?? (_case === 'switched off' ? '' : 'simulator'));
		for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value);
		const endpoint = await freshEndpoint();
		expect((await call(endpoint, eventFor(browser(), 'GET', '/payments-simulator'))).status).toBe(404);
		expect(
			(await call(endpoint, eventFor(browser(), 'POST', '/payments-simulator', { form: { cents: '1000' } }))).status,
		).toBe(404);
	});

	it('answers 404 in a production build, whatever the switch says', async () => {
		vi.stubEnv('DEV', false);
		const endpoint = await freshEndpoint();
		expect((await call(endpoint, eventFor(browser(), 'GET', '/payments-simulator'))).status).toBe(404);
		expect(
			(await call(endpoint, eventFor(browser(), 'POST', '/payments-simulator', { form: { cents: '1000' } }))).status,
		).toBe(404);
	});
});
