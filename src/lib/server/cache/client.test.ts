import type { Requester, UpstashRequest } from '@upstash/redis';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' }));

const {
	classifyRedisFailure,
	createRedisGuard,
	redisLaneOf,
	REDIS_SUSPEND_MAX_MS,
	REDIS_SUSPEND_QUOTA_MS,
	REDIS_SUSPEND_REFUSED_MS,
	REDIS_SUSPEND_TRANSIENT_MS,
	RedisSuspendedError,
} = await import('./client');

const READ: UpstashRequest = { body: ['get', 'session:epoch'] };
const WRITE: UpstashRequest = { body: ['rpush', 'analytics:page-requests:pending', '{}'] };

type Mode = 'healthy' | 'refuse-writes-thrown' | 'refuse-writes-answered' | 'quota' | 'down' | 'command-error';

function fakeProvider(initial: Mode = 'healthy') {
	const provider = {
		mode: initial,
		calls: 0,
		gate: null as Promise<void> | null,
		async request(req: UpstashRequest) {
			provider.calls++;
			if (provider.gate) await provider.gate;
			const lane = redisLaneOf(req);
			switch (provider.mode) {
				case 'down':
					throw new TypeError('fetch failed');
				case 'quota':
					throw new Error(
						`ERR max requests limit exceeded. Limit: 500000, Usage: 500000, command was: ${JSON.stringify(req.body)}`,
					);
				case 'command-error':
					throw new Error(`WRONGTYPE Operation against a key holding the wrong kind of value, command was: []`);
				case 'refuse-writes-thrown':
					if (lane === 'write') throw new Error(`ERR write refused, command was: ${JSON.stringify(req.body)}`);
					return { result: null };
				case 'refuse-writes-answered':
					if (lane === 'write') return { error: 'ERR write refused' };
					return { result: null };
				default:
					return { result: lane === 'write' ? 1 : null };
			}
		},
	};
	return provider as typeof provider & Requester;
}

function clock(start = Date.parse('2026-12-16T10:00:00Z')) {
	const c = { t: start, now: () => c.t, advance: (ms: number) => (c.t += ms) };
	return c;
}

function guarded(mode: Mode = 'healthy') {
	const time = clock();
	const logs: string[] = [];
	const guard = createRedisGuard(time.now, (line: string) => logs.push(line));
	const provider = fakeProvider(mode);
	return { time, logs, guard, provider, client: guard.wrap(provider) };
}

afterEach(() => vi.restoreAllMocks());

describe('classifyRedisFailure', () => {
	it.each([
		['ERR max requests limit exceeded. Limit: 500000, Usage: 500000', 'quota'],
		['ERR max monthly bandwidth limit exceeded', 'quota'],
		['HTTP 429 Too Many Requests', 'quota'],
		['WRONGPASS invalid username-password pair', 'configuration'],
		['Unauthorized', 'configuration'],
		['NOPERM this user has no permissions to run the command', 'configuration'],
		['ERR something Upstash has never said before', 'refused'],
		["READONLY You can't write against a read only replica.", 'refused'],
		['WRONGTYPE Operation against a key holding the wrong kind of value', 'command'],
		['NOSCRIPT No matching script. Please use EVAL.', 'command'],
		['ERR wrong number of arguments for command', 'command'],
		['ERR syntax error', 'command'],
		['ERR Error running script (call to f_x): @user_script:1: oops', 'command'],
	])('%s → %s', (message, kind) => {
		expect(classifyRedisFailure(new Error(message))).toBe(kind);
	});

	it('reads the server words only, never the keys the SDK appends', () => {
		expect(classifyRedisFailure(new Error('WRONGTYPE wrong kind, command was: ["incr","quota:limit-exceeded"]'))).toBe(
			'command',
		);
	});

	it('treats an unreachable host, a timeout and an HTML error page as transient', () => {
		expect(classifyRedisFailure(new TypeError('fetch failed'))).toBe('transient');
		expect(classifyRedisFailure(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))).toBe(
			'transient',
		);
		const page = Object.assign(new Error('<html>Bad gateway</html>'), { name: 'UpstashJSONParseError' });
		expect(classifyRedisFailure(page)).toBe('transient');
	});
});

describe('redisLaneOf', () => {
	it('reads only when every command reads', () => {
		expect(redisLaneOf(READ)).toBe('read');
		expect(redisLaneOf(WRITE)).toBe('write');
		expect(redisLaneOf({ body: ['EVALSHA', 'sha', '1', 'k'] })).toBe('write');
		expect(
			redisLaneOf({
				path: ['pipeline'],
				body: [
					['get', 'a'],
					['llen', 'b'],
				],
			}),
		).toBe('read');
		expect(
			redisLaneOf({
				path: ['pipeline'],
				body: [
					['get', 'a'],
					['set', 'b', '1'],
				],
			}),
		).toBe('write');
	});
});

describe('guard lifecycle against a fake provider and clock', () => {
	it.each([
		'refuse-writes-thrown',
		'refuse-writes-answered',
	] as const)('healthy → refused → suspended → recovery (%s)', async (refusal) => {
		const { time, logs, guard, provider, client } = guarded();

		await expect(client.request(WRITE)).resolves.toEqual({ result: 1 });
		expect(guard.suspendedUntil('write')).toBeNull();

		provider.mode = refusal;
		const refused = client.request(WRITE);
		if (refusal === 'refuse-writes-thrown') await expect(refused).rejects.toThrow('write refused');
		else await expect(refused).resolves.toEqual({ error: 'ERR write refused' });
		expect(guard.suspendedUntil('write')).toBe(time.t + REDIS_SUSPEND_REFUSED_MS);
		expect(guard.suspendedUntil('read')).toBeNull();
		expect(logs).toHaveLength(1);
		expect(logs[0]).toContain('writes skipped for 60 s');
		expect(logs[0]).not.toContain('analytics:page-requests');

		const sentBefore = provider.calls;
		await expect(client.request(WRITE)).rejects.toBeInstanceOf(RedisSuspendedError);
		await expect(client.request(READ)).resolves.toEqual({ result: null });
		expect(provider.calls).toBe(sentBefore + 1);

		time.advance(REDIS_SUSPEND_REFUSED_MS);
		provider.mode = 'healthy';
		await expect(client.request(WRITE)).resolves.toEqual({ result: 1 });
		expect(guard.suspendedUntil('write')).toBeNull();
		expect(guard.counts()).toMatchObject({ probes: 1, suspensions: 1, refusedLocally: 1 });
	});

	it('reads a refusal answered inside a pipeline', async () => {
		const { guard, client } = guarded();
		const answered = [{ result: 'ok' }, { error: 'ERR write refused' }];
		const pipelined = guard.wrap({ request: async () => answered } as unknown as Requester);
		await expect(
			pipelined.request({
				path: ['pipeline'],
				body: [
					['get', 'a'],
					['rpush', 'b', '1'],
				],
			}),
		).resolves.toBe(answered);
		expect(guard.suspendedUntil('write')).not.toBeNull();
		await expect(client.request(WRITE)).rejects.toBeInstanceOf(RedisSuspendedError);
	});

	it('lets one probe through when many requests arrive at once after the cool-down', async () => {
		const { time, guard, provider, client } = guarded('quota');
		await expect(client.request(WRITE)).rejects.toThrow('limit exceeded');
		time.advance(REDIS_SUSPEND_QUOTA_MS);

		let release = () => {};
		provider.gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		provider.mode = 'healthy';
		const callsBefore = provider.calls;
		const burst = Array.from({ length: 50 }, () => client.request(WRITE));
		release();
		const results = await Promise.allSettled(burst);

		expect(provider.calls - callsBefore).toBe(1);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(results.filter((r) => r.status === 'rejected' && r.reason instanceof RedisSuspendedError)).toHaveLength(49);
		expect(guard.suspendedUntil('write')).toBeNull();
	});

	it('names a quota refusal until a probe succeeds, past the cool-down', async () => {
		const { time, guard, provider, client } = guarded('quota');
		expect(guard.refusal()).toBeNull();
		await expect(client.request(WRITE)).rejects.toThrow('limit exceeded');
		expect(guard.refusal()).toBe('quota');
		time.advance(REDIS_SUSPEND_QUOTA_MS);
		expect(guard.refusal()).toBe('quota');
		provider.mode = 'healthy';
		await client.request(READ);
		expect(guard.refusal()).toBe('quota');
		await client.request(WRITE);
		expect(guard.refusal()).toBeNull();
		provider.mode = 'down';
		await expect(client.request(READ)).rejects.toThrow('fetch failed');
		expect(guard.refusal()).toBe('transient');
	});

	it('counts a burst that fails together as one suspension and one log line', async () => {
		const { logs, guard, provider, client } = guarded('healthy');
		let release = () => {};
		provider.gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		provider.mode = 'quota';
		const burst = Array.from({ length: 20 }, () => client.request(WRITE));
		release();
		await Promise.allSettled(burst);
		expect(provider.calls).toBe(20);
		expect(guard.counts().suspensions).toBe(1);
		expect(logs).toHaveLength(1);
	});

	it('doubles the cool-down on continued failure up to the ceiling', async () => {
		const { time, guard, client } = guarded('refuse-writes-thrown');
		const coolDowns: number[] = [];
		for (let failure = 0; failure < 9; failure++) {
			await expect(client.request(WRITE)).rejects.toThrow();
			const until = guard.suspendedUntil('write') ?? 0;
			coolDowns.push(until - time.t);
			time.advance(until - time.t);
		}
		expect(coolDowns).toEqual([
			60_000,
			120_000,
			240_000,
			480_000,
			960_000,
			1_920_000,
			REDIS_SUSPEND_MAX_MS,
			REDIS_SUSPEND_MAX_MS,
			REDIS_SUSPEND_MAX_MS,
		]);
	});

	it('bounds a month of continued refusal at one write attempt every 30 s to under 730 sent writes', async () => {
		const { time, logs, guard, provider, client } = guarded('refuse-writes-thrown');
		const attempts = (30 * 24 * 3_600) / 30;
		let reads = 0;
		for (let attempt = 0; attempt < attempts; attempt++) {
			await client.request(WRITE).catch(() => {});
			if (attempt % 2 === 0) {
				await client.request(READ);
				reads++;
			}
			time.advance(30_000);
		}
		const writesSent = provider.calls - reads;
		expect(writesSent).toBeLessThan(730);
		expect(logs.length).toBe(writesSent);
		expect(guard.counts().refusedLocally).toBe(attempts - writesSent);
	});

	it('suspends every command when the host is unreachable, even after a write', async () => {
		const { time, guard, provider, client } = guarded('down');
		await expect(client.request(WRITE)).rejects.toThrow('fetch failed');
		expect(guard.suspendedUntil('read')).toBe(time.t + REDIS_SUSPEND_TRANSIENT_MS);
		await expect(client.request(READ)).rejects.toBeInstanceOf(RedisSuspendedError);
		expect(provider.calls).toBe(1);
	});

	it('suspends every command when a read is refused', async () => {
		const { guard, client } = guarded('quota');
		await expect(client.request(READ)).rejects.toThrow('limit exceeded');
		expect(guard.suspendedUntil('read')).not.toBeNull();
		expect(guard.suspendedUntil('write')).not.toBeNull();
	});

	it('leaves the client usable after a command error', async () => {
		const { guard, provider, client } = guarded('command-error');
		await expect(client.request(WRITE)).rejects.toThrow('WRONGTYPE');
		await expect(client.request(WRITE)).rejects.toThrow('WRONGTYPE');
		expect(provider.calls).toBe(2);
		expect(guard.suspendedUntil('write')).toBeNull();
	});

	it('probes once after an instance restart and suspends again at the first cool-down', async () => {
		const before = guarded('refuse-writes-thrown');
		for (let failure = 0; failure < 4; failure++) {
			await before.client.request(WRITE).catch(() => {});
			before.time.advance(REDIS_SUSPEND_MAX_MS);
		}

		const restarted = createRedisGuard(before.time.now, () => {});
		const client = restarted.wrap(before.provider);
		const callsBefore = before.provider.calls;
		await expect(client.request(WRITE)).rejects.toThrow('write refused');
		await expect(client.request(WRITE)).rejects.toBeInstanceOf(RedisSuspendedError);
		expect(before.provider.calls - callsBefore).toBe(1);
		expect(restarted.suspendedUntil('write')).toBe(before.time.t + REDIS_SUSPEND_REFUSED_MS);
	});

	it('forwards the read-your-writes session to the real requester', () => {
		const { provider, client } = guarded();
		client.upstashSyncToken = 'tok';
		expect((provider as unknown as Requester).upstashSyncToken).toBe('tok');
	});
});
