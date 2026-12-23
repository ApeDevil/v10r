import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));

const { CHARGE_ALLOWANCE_SCRIPT, memoryAllowanceLedger, redisAllowanceLedger } = await import(
	'#lib/server/http/allowance-ledger.ts'
);
const { createInFlightLimit } = await import('#lib/server/http/in-flight-limit.ts');
const { createLocalLimiter } = await import('#lib/server/http/rate-limit.ts');
const { createPatternReadEndpoint } = await import('./pattern-read.adapter.ts');
const { PATTERN_READ_ALLOWANCE } = await import('./pattern-read-allowance.ts');
const { MCP_CLIENT_HEADERS } = await import('#lib/server/mcp/mcp-post.ts');
const { CALLER_CLASSES, RESOURCE_ALLOWANCES, RESOURCE_OPERATIONS } = await import(
	'#lib/server/entitlement/resource-allowances.ts'
);

type EndpointOptions = Parameters<typeof createPatternReadEndpoint>[0];
type Endpoint = ReturnType<typeof createPatternReadEndpoint>;
type Access = Awaited<ReturnType<EndpointOptions['verifyAccess']>>;
type Ledger = NonNullable<EndpointOptions['ledger']>;

const ROOT = process.cwd();
const ADDRESS = '203.0.113.1';
const NOON = Date.parse('2026-12-20T12:00:00Z');
const MIDNIGHT = Date.parse('2026-12-21T00:00:00Z');
const BOUNDS = {
	...PATTERN_READ_ALLOWANCE,
	perAddressPerMinute: 1_000,
	perClientPerDay: 2,
	perAccountPerMinute: 100,
	perAccountPerDay: 3,
	sitePerDay: 5,
};

interface Work {
	redis: number;
	neon: number;
	served: number;
}

type AccountState = 'live' | 'revoked' | 'banned';

interface Fixture {
	work: Work;
	clock: { now: number };
	redis: { fails: Error | null };
	neon: { fails: boolean };
	accounts: Map<string, AccountState>;
	ledger: Ledger;
	verifyAccess: EndpointOptions['verifyAccess'];
}

type SurfaceUnderTest = (options: EndpointOptions, fixture: Fixture) => Endpoint;

const TOKENS: Record<string, { userId: string; clientId: string }> = {
	'alice-a': { userId: 'alice', clientId: 'app-a' },
	'alice-b': { userId: 'alice', clientId: 'app-b' },
	'bob-a': { userId: 'bob', clientId: 'app-a' },
	'carol-a': { userId: 'carol', clientId: 'app-a' },
	'owner-a': { userId: 'owner', clientId: 'app-a' },
};
const UNPROVEN_TOKENS = ['bad-signature', 'expired', 'other-audience'];

function challenge(description?: string): Response {
	const detail = description ? `, error="invalid_token", error_description="${description}"` : '';
	return new Response(JSON.stringify({ error: 'invalid_token' }), {
		status: 401,
		headers: {
			'www-authenticate': `Bearer resource_metadata="https://v10r.test/.well-known/oauth-protected-resource/api/mcp/patterns", scope="mcp:patterns:read"${detail}`,
		},
	});
}

function fixture(): Fixture {
	const work: Work = { redis: 0, neon: 0, served: 0 };
	const clock = { now: NOON };
	const redis = { fails: null as Error | null };
	const neon = { fails: false };
	const accounts = new Map<string, AccountState>();
	const counts = new Map<string, { used: number; expiresAt: number }>();

	const ledger = redisAllowanceLedger({
		async eval(script, keys, args) {
			work.redis++;
			if (redis.fails) throw redis.fails;
			if (script !== CHARGE_ALLOWANCE_SCRIPT) throw new Error('unexpected script');
			const weight = Number(args[0]);
			const used = (key: string) => {
				const entry = counts.get(key);
				return entry && entry.expiresAt > clock.now ? entry.used : 0;
			};
			const full = keys.findIndex((key, index) => used(key) + weight > Number(args[index + 1]));
			if (full !== -1) return full + 1;
			keys.forEach((key, index) => {
				counts.set(key, { used: used(key) + weight, expiresAt: clock.now + Number(args[keys.length + index + 1]) });
			});
			return 0;
		},
	});

	const verifyAccess = async (request: Request): Promise<Access> => {
		const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
		if (!token) return { ok: false, response: challenge() };
		if (token === 'no-scope')
			return { ok: false, response: new Response('{"error":"insufficient_scope"}', { status: 403 }) };
		const caller = TOKENS[token];
		if (!caller) return { ok: false, response: challenge('token is not valid') };
		work.neon++;
		if (neon.fails) return { ok: false, response: new Response('{}', { status: 503 }) };
		const state = accounts.get(`${caller.userId}:${caller.clientId}`) ?? accounts.get(caller.userId) ?? 'live';
		if (state !== 'live') return { ok: false, response: challenge(state) };
		return { ok: true, caller };
	};

	return { work, clock, redis, neon, accounts, ledger, verifyAccess };
}

function request(token: string | null, method = 'tools/list', userAgent?: string): Request {
	return new Request('https://v10r.test/api/mcp/patterns', {
		method: 'POST',
		headers: {
			...MCP_CLIENT_HEADERS,
			...(token ? { authorization: `Bearer ${token}` } : {}),
			...(userAgent ? { 'user-agent': userAgent } : {}),
		},
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} }),
	});
}

interface Observed {
	status: number;
	body: string;
	headers: Headers;
	redis: number;
	neon: number;
	served: number;
}

function instance(surface: SurfaceUnderTest, fx: Fixture, overrides: Partial<EndpointOptions> = {}) {
	const endpoint = surface(
		{
			enabled: true,
			verifyAccess: fx.verifyAccess,
			ledger: fx.ledger,
			allowance: BOUNDS,
			now: () => fx.clock.now,
			jitter: () => 0,
			report: () => {},
			...overrides,
		},
		fx,
	);
	return async (token: string | null, method = 'tools/list', address = ADDRESS, userAgent?: string) => {
		const before = { ...fx.work };
		const response = await endpoint(request(token, method, userAgent), address);
		const body = await response.text();
		if (response.status === 200 && body.includes('"result"')) fx.work.served++;
		return {
			status: response.status,
			body,
			headers: response.headers,
			redis: fx.work.redis - before.redis,
			neon: fx.work.neon - before.neon,
			served: fx.work.served - before.served,
		} satisfies Observed;
	};
}

interface Expectation {
	id: string;
	name: string;
	observe(surface: SurfaceUnderTest): Promise<string[]>;
}

function io(
	observed: Observed,
	want: { status: number; redis: number; neon: number; served: number },
	what: string,
): string[] {
	const problems: string[] = [];
	if (observed.status !== want.status) problems.push(`${what}: status ${observed.status}, expected ${want.status}`);
	if (observed.redis > want.redis)
		problems.push(`${what}: ${observed.redis} Redis commands, at most ${want.redis} allowed`);
	if (observed.neon > want.neon)
		problems.push(`${what}: ${observed.neon} Neon statements, at most ${want.neon} allowed`);
	if (observed.served !== want.served) problems.push(`${what}: served ${observed.served}, expected ${want.served}`);
	return problems;
}

const NOTHING_SPENT = { redis: 0, neon: 0, served: 0 };
const ONE_CALL = { status: 200, redis: 1, neon: 1, served: 1 };
const REFUSED_AT_THE_COUNTER = { status: 429, redis: 1, neon: 1, served: 0 };

const EXPECTATIONS: readonly Expectation[] = [
	{
		id: 'E-03',
		name: 'a crawler without a token gets the challenge and costs no shared work',
		async observe(surface) {
			const post = instance(surface, fixture());
			const answer = await post(null, 'tools/list', ADDRESS, 'Mozilla/5.0 (compatible; GPTBot/1.2)');
			return io(answer, { status: 401, ...NOTHING_SPENT }, 'crawler without a token');
		},
	},
	{
		id: 'E-04',
		name: 'a call without a token is told where to authorize, for which scope',
		async observe(surface) {
			const answer = await instance(surface, fixture())(null);
			const header = answer.headers.get('www-authenticate') ?? '';
			return [
				...io(answer, { status: 401, ...NOTHING_SPENT }, 'no token'),
				...(header.includes('resource_metadata=') && header.includes('mcp:patterns:read')
					? []
					: ['no token: the challenge names neither the resource metadata nor the scope']),
			];
		},
	},
	{
		id: 'E-05',
		name: 'a token that does not verify is refused without a row or a counter',
		async observe(surface) {
			const post = instance(surface, fixture());
			const problems: string[] = [];
			for (const token of UNPROVEN_TOKENS)
				problems.push(...io(await post(token), { status: 401, ...NOTHING_SPENT }, `${token} token`));
			problems.push(...io(await post('no-scope'), { status: 403, ...NOTHING_SPENT }, 'token without the scope'));
			return problems;
		},
	},
	{
		id: 'E-06',
		name: 'one address past its entry bound is refused before the token is looked at',
		async observe(surface) {
			const fx = fixture();
			const post = instance(surface, fx, { entry: createLocalLimiter(2, '1 m') });
			await post('alice-a');
			await post('alice-a');
			return io(await post('alice-a'), { status: 429, ...NOTHING_SPENT }, 'third call from one address');
		},
	},
	{
		id: 'E-07',
		name: 'a revoked application is refused on its next call, for one liveness read and no counter',
		async observe(surface) {
			const fx = fixture();
			const post = instance(surface, fx);
			const first = await post('alice-a');
			fx.accounts.set('alice:app-a', 'revoked');
			return [
				...io(first, ONE_CALL, 'before the revocation'),
				...io(await post('alice-a'), { status: 401, redis: 0, neon: 1, served: 0 }, 'after the revocation'),
				...io(await post('alice-b'), ONE_CALL, 'the account’s other application'),
			];
		},
	},
	{
		id: 'E-09',
		name: 'a suspended account is refused on its next call',
		async observe(surface) {
			const fx = fixture();
			const post = instance(surface, fx);
			await post('alice-a');
			fx.accounts.set('alice', 'banned');
			return io(await post('alice-b'), { status: 401, redis: 0, neon: 1, served: 0 }, 'suspended account');
		},
	},
	{
		id: 'E-10',
		name: 'an admitted call costs one counter command and one liveness read',
		async observe(surface) {
			return io(await instance(surface, fixture())('alice-a'), ONE_CALL, 'admitted call');
		},
	},
	{
		id: 'E-11',
		name: 'an application at its own bound is refused while the account has allowance left',
		async observe(surface) {
			const post = instance(surface, fixture());
			await post('alice-a');
			await post('alice-a');
			const refused = await post('alice-a');
			return [
				...io(refused, REFUSED_AT_THE_COUNTER, 'application at its bound'),
				...(refused.body.includes('"limit":"client"') ? [] : ['application at its bound: not named as the limit']),
			];
		},
	},
	{
		id: 'E-12',
		name: 'another application of the same account is still admitted',
		async observe(surface) {
			const post = instance(surface, fixture());
			await post('alice-a');
			await post('alice-a');
			await post('alice-a');
			return io(await post('alice-b'), ONE_CALL, 'second application');
		},
	},
	{
		id: 'E-13',
		name: 'an account at its bound is refused on every application until the daily reset',
		async observe(surface) {
			const post = instance(surface, fixture());
			await post('alice-a');
			await post('alice-a');
			await post('alice-b');
			const refused = await post('alice-b');
			const wait = Number(refused.headers.get('retry-after'));
			return [
				...io(refused, REFUSED_AT_THE_COUNTER, 'account at its bound'),
				...(refused.body.includes('"limit":"account"') ? [] : ['account at its bound: not named as the limit']),
				...(wait >= (MIDNIGHT - NOON) / 1000
					? []
					: [`account at its bound: Retry-After ${wait} s ends before the reset`]),
			];
		},
	},
	{
		id: 'E-16',
		name: 'the site pool refuses every account, the owner’s included',
		async observe(surface) {
			const post = instance(surface, fixture());
			for (const token of ['alice-a', 'alice-a', 'alice-b', 'bob-a', 'bob-a']) await post(token);
			const problems: string[] = [];
			for (const token of ['carol-a', 'owner-a']) {
				const refused = await post(token);
				problems.push(...io(refused, REFUSED_AT_THE_COUNTER, `${token} at site exhaustion`));
				if (!refused.body.includes('"limit":"site"')) problems.push(`${token}: the site is not named as the limit`);
			}
			return problems;
		},
	},
	{
		id: 'E-18',
		name: 'concurrent calls through several instances never serve more than the account bound',
		async observe(surface) {
			const fx = fixture();
			const allowance = { ...BOUNDS, perClientPerDay: 10, perAccountPerDay: 10, sitePerDay: 1_000 };
			const instances = [0, 1, 2].map(() =>
				instance(surface, fx, { allowance, inFlight: createInFlightLimit(100, 100) }),
			);
			const answers = await Promise.all(
				Array.from({ length: 45 }, (_, n) => instances[n % 3](n % 2 ? 'alice-a' : 'alice-b')),
			);
			const served = answers.filter((answer) => answer.status === 200).length;
			const unexpected = answers.filter((answer) => ![200, 429, 503].includes(answer.status)).length;
			return [
				...(served === 10 ? [] : [`${served} calls served, the account bound is 10`]),
				...(unexpected === 0 ? [] : [`${unexpected} answers outside 200, 429 and 503`]),
				...(fx.work.redis <= 45 ? [] : [`${fx.work.redis} Redis commands for 45 calls`]),
				...(fx.work.neon <= 45 ? [] : [`${fx.work.neon} Neon statements for 45 calls`]),
			];
		},
	},
	{
		id: 'E-19',
		name: 'an account past its in-flight bound waits two seconds',
		async observe(surface) {
			const inFlight = { tryEnter: () => null, snapshot: () => ({ total: 0, keys: 0 }) };
			const busy = await instance(surface, fixture(), { inFlight })('alice-a');
			return [
				...io(busy, { status: 503, redis: 1, neon: 1, served: 0 }, 'in-flight bound'),
				...(busy.headers.get('retry-after') === '2' ? [] : ['in-flight bound: Retry-After is not 2']),
			];
		},
	},
	{
		id: 'E-20',
		name: 'a failing counter store refuses the call and serves nothing',
		async observe(surface) {
			const fx = fixture();
			fx.redis.fails = new Error('ECONNRESET');
			const answer = await instance(surface, fx)('alice-a');
			return [
				...io(answer, { status: 503, redis: 1, neon: 1, served: 0 }, 'store failure'),
				...(answer.body.includes('temporarily_unavailable') ? [] : ['store failure: not reported as unavailable']),
			];
		},
	},
	{
		id: 'E-22',
		name: 'a suspended or missing counter store refuses the call and serves nothing',
		async observe(surface) {
			const fx = fixture();
			const suspended = new Error('Upstash Redis suspended in this process');
			suspended.name = 'RedisSuspendedError';
			fx.redis.fails = suspended;
			return [
				...io(await instance(surface, fx)('alice-a'), { status: 503, redis: 1, neon: 1, served: 0 }, 'suspended store'),
				...io(
					await instance(surface, fx, { ledger: null })('alice-a'),
					{ status: 503, redis: 0, neon: 1, served: 0 },
					'no store',
				),
			];
		},
	},
	{
		id: 'E-23',
		name: 'an unreadable liveness refuses the call before any counter is spent',
		async observe(surface) {
			const fx = fixture();
			fx.neon.fails = true;
			return io(await instance(surface, fx)('alice-a'), { status: 503, redis: 0, neon: 1, served: 0 }, 'liveness down');
		},
	},
	{
		id: 'E-24',
		name: 'a refusal just before midnight asks to wait past the reset, inside the jitter window',
		async observe(surface) {
			const fx = fixture();
			fx.clock.now = MIDNIGHT - 5_000;
			const post = instance(surface, fx, { allowance: { ...BOUNDS, sitePerDay: 0 }, jitter: () => 1 });
			const wait = Number((await post('alice-a')).headers.get('retry-after'));
			const latest = 5 + BOUNDS.resetJitterMs / 1000;
			return wait >= 5 && wait <= latest ? [] : [`Retry-After ${wait} s, expected between 5 and ${latest}`];
		},
	},
	{
		id: 'E-25',
		name: 'an exhausted pool admits again once the clock passes the reset',
		async observe(surface) {
			const fx = fixture();
			const post = instance(surface, fx);
			for (const token of ['alice-a', 'alice-a', 'alice-b', 'alice-b']) await post(token);
			fx.clock.now = MIDNIGHT;
			return io(await post('alice-a'), ONE_CALL, 'after the reset');
		},
	},
	{
		id: 'E-27',
		name: 'a second application adds nothing to the account’s pool',
		async observe(surface) {
			const post = instance(surface, fixture());
			const answers = [];
			for (const token of ['alice-a', 'alice-b', 'alice-a', 'alice-b', 'alice-a', 'alice-b'])
				answers.push(await post(token));
			const served = answers.filter((answer) => answer.status === 200).length;
			return served === BOUNDS.perAccountPerDay
				? []
				: [`two applications were served ${served} calls, the account bound is ${BOUNDS.perAccountPerDay}`];
		},
	},
	{
		id: 'K-01',
		name: 'a keep-alive ping costs what a call costs and draws from the same allowance',
		async observe(surface) {
			const post = instance(surface, fixture());
			const first = await post('alice-a', 'ping');
			await post('alice-a', 'ping');
			return [
				...io(first, ONE_CALL, 'keep-alive ping'),
				...io(await post('alice-a', 'ping'), REFUSED_AT_THE_COUNTER, 'ping past the application bound'),
			];
		},
	},
];

async function expectationFailures(surface: SurfaceUnderTest): Promise<Record<string, string[]>> {
	const failures: Record<string, string[]> = {};
	for (const expectation of EXPECTATIONS) {
		const problems = await expectation.observe(surface);
		if (problems.length > 0) failures[expectation.id] = problems;
	}
	return failures;
}

const asBuilt: SurfaceUnderTest = (options) => createPatternReadEndpoint(options);

function withLedger(change: (ledger: Ledger, fx: Fixture) => Ledger): SurfaceUnderTest {
	return (options, fx) =>
		createPatternReadEndpoint({ ...options, ledger: options.ledger ? change(options.ledger, fx) : options.ledger });
}

const SEEDED_REGRESSIONS: Readonly<Record<string, { breaks: readonly string[]; surface: SurfaceUnderTest }>> = {
	'the allowance is charged before the token is checked': {
		breaks: ['E-03', 'E-04', 'E-05'],
		surface: (options, fx) => {
			const endpoint = createPatternReadEndpoint(options);
			return async (req, address) => {
				await fx.ledger
					.charge({
						counters: [{ name: 'site', key: 'seed:site', limit: 1e9, windowMs: 86_400_000 }],
						weight: 1,
						now: fx.clock.now,
					})
					.catch(() => {});
				return endpoint(req, address);
			};
		},
	},
	'every refused token writes a rejection row': {
		breaks: ['E-03', 'E-04', 'E-05'],
		surface: (options, fx) => {
			const endpoint = createPatternReadEndpoint(options);
			return async (req, address) => {
				const response = await endpoint(req, address);
				if (response.status === 401 || response.status === 403) fx.work.neon++;
				return response;
			};
		},
	},
	'the entry bound is gone': {
		breaks: ['E-06'],
		surface: (options) =>
			createPatternReadEndpoint({ ...options, entry: { limit: async () => ({ success: true, reset: 0 }) } as never }),
	},
	'liveness is remembered for the life of the instance': {
		breaks: ['E-07', 'E-09'],
		surface: (options) => {
			const remembered = new Map<string, Access>();
			return createPatternReadEndpoint({
				...options,
				verifyAccess: async (req) => {
					const key = req.headers.get('authorization') ?? '';
					const known = remembered.get(key.replace(/-.$/, ''));
					if (known) return known;
					const access = await options.verifyAccess(req);
					if (access.ok) remembered.set(key.replace(/-.$/, ''), access);
					return access;
				},
			});
		},
	},
	'liveness is read twice per call': {
		breaks: ['E-10', 'K-01'],
		surface: (options) =>
			createPatternReadEndpoint({
				...options,
				verifyAccess: async (req) => {
					await options.verifyAccess(req.clone());
					return options.verifyAccess(req);
				},
			}),
	},
	'each counter is its own command': {
		breaks: ['E-10', 'E-11', 'E-13', 'E-16', 'K-01'],
		surface: withLedger((ledger) => ({
			shared: true,
			async charge(charge) {
				let verdict: Awaited<ReturnType<Ledger['charge']>> = { charged: true };
				for (const counter of charge.counters) {
					const one = await ledger.charge({ ...charge, counters: [counter] });
					if (!one.charged && verdict.charged) verdict = one;
				}
				return verdict;
			},
		})),
	},
	'the account pool is dropped, so each application brings its own': {
		breaks: ['E-13', 'E-27'],
		surface: withLedger((ledger) => ({
			shared: true,
			charge: (charge) =>
				ledger.charge({ ...charge, counters: charge.counters.filter((counter) => counter.name !== 'account') }),
		})),
	},
	'the owner’s account skips the counters': {
		breaks: ['E-16'],
		surface: withLedger((ledger) => ({
			shared: true,
			charge: async (charge) =>
				charge.counters.some((counter) => counter.key.includes(':owner')) ? { charged: true } : ledger.charge(charge),
		})),
	},
	'a store failure admits the call': {
		breaks: ['E-20', 'E-22'],
		surface: (options) =>
			createPatternReadEndpoint({
				...options,
				ledger: {
					shared: true,
					charge: async (charge) =>
						options.ledger
							? options.ledger.charge(charge).catch(() => ({ charged: true as const }))
							: { charged: true },
				},
			}),
	},
	'the counters are charged before liveness is known': {
		breaks: ['E-07', 'E-09', 'E-23'],
		surface: (options, fx) => {
			const endpoint = createPatternReadEndpoint(options);
			return async (req, address) => {
				if (TOKENS[/^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? '']) fx.work.redis++;
				return endpoint(req, address);
			};
		},
	},
	'a ping is answered without drawing from the allowance': {
		breaks: ['K-01'],
		surface: (options) => {
			const endpoint = createPatternReadEndpoint(options);
			const free = createPatternReadEndpoint({ ...options, allowance: { ...BOUNDS, callWeight: 0 } });
			return async (req, address) => ((await req.clone().text()).includes('"ping"') ? free : endpoint)(req, address);
		},
	},
	'each instance keeps its own count': {
		breaks: ['E-18'],
		surface: (options) => createPatternReadEndpoint({ ...options, ledger: memoryAllowanceLedger() }),
	},
	'an application at its bound blocks the whole account': {
		breaks: ['E-12'],
		surface: withLedger((ledger) => ({
			shared: true,
			charge: (charge) =>
				ledger.charge({
					...charge,
					counters: charge.counters.map((counter) =>
						counter.name === 'client' ? { ...counter, key: counter.key.replace(/:[^:]+$/, '') } : counter,
					),
				}),
		})),
	},
	'a busy refusal names no wait': {
		breaks: ['E-19'],
		surface: (options) => {
			const endpoint = createPatternReadEndpoint(options);
			return async (req, address) => {
				const response = await endpoint(req, address);
				if (response.status !== 503) return response;
				const headers = new Headers(response.headers);
				headers.delete('Retry-After');
				return new Response(response.body, { status: 503, headers });
			};
		},
	},
	'the daily windows never reset': {
		breaks: ['E-25'],
		surface: (options) => createPatternReadEndpoint({ ...options, now: () => NOON }),
	},
	'a refusal names no wait past the reset': {
		breaks: ['E-13', 'E-24'],
		surface: (options) => {
			const endpoint = createPatternReadEndpoint(options);
			return async (req, address) => {
				const response = await endpoint(req, address);
				if (response.status !== 429) return response;
				const headers = new Headers(response.headers);
				headers.set('Retry-After', '1');
				return new Response(response.body, { status: 429, headers });
			};
		},
	},
};

describe('hosted Pattern MCP: access and cost expectations', () => {
	it('the surface as built meets every expectation', async () => {
		expect(await expectationFailures(asBuilt)).toEqual({});
	});

	it.each(Object.entries(SEEDED_REGRESSIONS))('seeded regression fails: %s', async (_name, { breaks, surface }) => {
		const failures = await expectationFailures(surface);
		for (const id of breaks) expect(failures[id], id).toBeDefined();
	});

	it('every expectation is broken by at least one seeded regression', () => {
		const broken = new Set(Object.values(SEEDED_REGRESSIONS).flatMap((seed) => seed.breaks));
		const unproven = EXPECTATIONS.map((expectation) => expectation.id).filter((id) => !broken.has(id));
		expect(unproven).toEqual([]);
	});

	it('E-33: no allowance is unlimited or missing', () => {
		for (const [name, bound] of Object.entries(PATTERN_READ_ALLOWANCE)) {
			expect(Number.isFinite(bound) && bound > 0, name).toBe(true);
		}
		for (const operation of RESOURCE_OPERATIONS)
			for (const callerClass of CALLER_CLASSES) {
				const allowance = RESOURCE_ALLOWANCES[operation][callerClass];
				if (allowance.verdict !== 'bounded') continue;
				expect(allowance.bounds.length, `${operation}/${callerClass}`).toBeGreaterThan(0);
				for (const bound of allowance.bounds)
					expect(Number.isFinite(bound.max) && bound.max > 0, `${operation}/${callerClass}`).toBe(true);
			}
	});
});

type Coverage =
	| { by: 'this file' }
	| { by: 'test'; file: string; title: string }
	| { by: 'check'; command: string }
	| { by: 'not built'; reason: string };

const elsewhere = (file: string, title: string): Coverage => ({ by: 'test', file, title });
const ADMISSION = 'src/lib/server/entitlement/admission.test.ts';
const ISSUANCE = 'src/lib/server/auth/oauth-issuance-controls.pglite.test.ts';
const AUTHORIZED = 'src/lib/server/mcp/pattern-read/pattern-read.pglite.test.ts';

const POLICY_TABLE: Readonly<Record<string, Coverage>> = {
	'E-01': { by: 'check', command: 'cost:access' },
	'E-02': elsewhere(ADMISSION, 'refuses a crawler before any count is spent'),
	'E-03': { by: 'this file' },
	'E-04': { by: 'this file' },
	'E-05': { by: 'this file' },
	'E-06': { by: 'this file' },
	'E-07': { by: 'this file' },
	'E-08': {
		by: 'not built',
		reason: 'liveness is not cached: the owner kept revocation immediate (#324, 20 Dec), so E-07 holds on every call',
	},
	'E-09': { by: 'this file' },
	'E-10': { by: 'this file' },
	'E-11': { by: 'this file' },
	'E-12': { by: 'this file' },
	'E-13': { by: 'this file' },
	'E-14': { by: 'not built', reason: 'no class shares: one site pool bounds every account (RE-02 D3 undecided)' },
	'E-15': { by: 'not built', reason: 'no trusted grant exists (RE-02 D2 undecided, a new privilege)' },
	'E-16': { by: 'this file' },
	'E-17': elsewhere(
		ISSUANCE,
		'with both counts used up, sign-in, an earlier authorization, refresh and revocation still work',
	),
	'E-18': { by: 'this file' },
	'E-19': { by: 'this file' },
	'E-20': { by: 'this file' },
	'E-21': elsewhere(
		'src/lib/server/http/rate-limit.test.ts',
		'counts locally (not 500, not a blanket refusal) when Redis throws at runtime',
	),
	'E-22': { by: 'this file' },
	'E-23': { by: 'this file' },
	'E-24': { by: 'this file' },
	'E-25': { by: 'this file' },
	'E-26': { by: 'not built', reason: 'every call weighs one, so nothing is reserved and settled' },
	'E-27': { by: 'this file' },
	'E-28': elsewhere(
		ISSUANCE,
		'a denial, a failed consent and a replayed consent are not counted; an accepted one is, until the cap',
	),
	'E-29': elsewhere(
		ISSUANCE,
		'invalid registrations do not drain the count; past it, 429 with Retry-After and no client',
	),
	'E-30': elsewhere(
		'src/routes/api/mcp/bearer-surfaces.test.ts',
		'records a failed credential as a gate rejection, not as a tool error',
	),
	'E-31': elsewhere('src/routes/api/mcp/public/server.test.ts', 'writes NOTHING when the request is rate-limited'),
	'E-32': elsewhere(
		'src/lib/server/entitlement/resource-pressure.test.ts',
		'auth, security, abuse, privacy and audit stay outside the pressure policy',
	),
	'E-33': { by: 'this file' },
	'E-34': elsewhere(
		'src/lib/server/entitlement/resource-allowances.test.ts',
		'names an enforcing file that exists for every bound the seam does not run',
	),
};

const SECURITY_CHECKS_KEPT: readonly Coverage[] = [
	elsewhere(AUTHORIZED, 'refuses a token exchange without the PKCE verifier'),
	elsewhere(AUTHORIZED, 'an authorization code works once'),
	elsewhere(AUTHORIZED, 'a rotated-out refresh token is spent'),
	elsewhere(AUTHORIZED, 'an expired access token is refused'),
	elsewhere(AUTHORIZED, 'a token for MCP 3D does not open the Pattern MCP, nor the other way round'),
	elsewhere(
		AUTHORIZED,
		'the administrator machine credential opens nothing here, and an OAuth token opens nothing there',
	),
	elsewhere(AUTHORIZED, 'revoking the application refuses its unexpired token and its refresh token'),
	elsewhere(AUTHORIZED, 'a suspended account is refused'),
	elsewhere(AUTHORIZED, 'answers 503 when liveness cannot be read, and charges nothing'),
	elsewhere(AUTHORIZED, 'the anonymous public Pattern MCP still answers without any token'),
	elsewhere(
		ISSUANCE,
		'when the shared store fails: new issuance is refused (503), while sign-in, refresh and revocation work',
	),
	elsewhere(
		'src/routes/api/mcp/bearer-surfaces.test.ts',
		'rate-limits BEFORE the bearer check (no unthrottled token brute-force)',
	),
	elsewhere('src/routes/api/mcp/bearer-surfaces.test.ts', 'writes nothing at all when rate-limited'),
	elsewhere('src/routes/api/mcp/v10r-lab/server.test.ts', 'the entry limit holds before the token is looked at'),
	elsewhere(
		'src/lib/server/entitlement/caller.test.ts',
		'suspends a banned account instead of granting it the registered allowance',
	),
];

describe('entitlement policy table (RE-02 §7)', () => {
	it('decides every row E-01 to E-34', () => {
		const ids = Array.from({ length: 34 }, (_, n) => `E-${String(n + 1).padStart(2, '0')}`);
		expect(Object.keys(POLICY_TABLE).sort()).toEqual(ids);
	});

	it('every row tested in this file has an expectation', () => {
		const here = new Set([...EXPECTATIONS.map((expectation) => expectation.id), 'E-33']);
		const claimed = Object.entries(POLICY_TABLE)
			.filter(([, coverage]) => coverage.by === 'this file')
			.map(([id]) => id);
		expect(claimed.filter((id) => !here.has(id))).toEqual([]);
	});

	it('every test another file is trusted for still exists under its title', () => {
		const missing = [...Object.values(POLICY_TABLE), ...SECURITY_CHECKS_KEPT]
			.filter((coverage) => coverage.by === 'test')
			.filter(({ file, title }) => !readFileSync(join(ROOT, file), 'utf8').includes(`it('${title}'`))
			.map(({ file, title }) => `${file}: ${title}`);
		expect(missing).toEqual([]);
	});

	it('every check a row names is a package script that the build gate runs', () => {
		const scripts = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts as Record<string, string>;
		for (const coverage of Object.values(POLICY_TABLE)) {
			if (coverage.by !== 'check') continue;
			expect(scripts[coverage.command], coverage.command).toBeDefined();
			expect(scripts['validate:build']).toContain(`bun run ${coverage.command}`);
		}
	});
});
