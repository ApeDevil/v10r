import type { Requester, UpstashRequest } from '@upstash/redis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' }));

const world = vi.hoisted(() => ({
	active: null as null | {
		redis: unknown;
		guard: { suspendedUntil(lane?: 'read' | 'write'): number | null };
		gauge: { level(): string };
	},
}));

vi.mock('#lib/server/cache/index.ts', () => ({
	get redis() {
		return world.active?.redis ?? null;
	},
	redisSuspendedUntil: (lane: 'read' | 'write' = 'read') => world.active?.guard.suspendedUntil(lane) ?? null,
}));
vi.mock('#lib/server/reserve/index.ts', () => ({
	redisCommandReserve: () => world.active?.gauge.level() ?? 'normal',
}));

import {
	BOT_HIT_WRITE_INTERVAL_MS,
	PAGE_REQUEST_BUFFER_CAP,
	PAGE_REQUEST_PENDING_CAP,
} from '#lib/server/analytics/config.ts';
import { createListBuffer, type ListBuffer, type ListBufferCoverage } from '#lib/server/analytics/list-buffer.ts';
import { createRedisGuard, type RedisGuard, redisLaneOf } from '#lib/server/cache/client.ts';
import { REDIS_COMMAND_RESERVE } from './config';
import {
	createReserveGauge,
	RESERVE_LEVELS,
	type ReserveGauge,
	type ReserveLevel,
	type ReservePolicy,
	type ReserveReading,
} from './reserve-level';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const PERIOD_START = Date.parse('2026-12-01T00:00:00Z');
const PERIOD = 31 * DAY;
const LIMIT = 500_000;
const TICK = 10 * SECOND;

const ON: ReservePolicy = { ...REDIS_COMMAND_RESERVE, enabled: true };
const OFF: ReservePolicy = { ...REDIS_COMMAND_RESERVE, enabled: false };

interface Upstash {
	used: number;
	limit: number;
	periodStartsAt: number;
	counted: Record<string, number>;
	refusedWrites: number;
	refusedBytes: number;
	sentBytes: number;
	list: unknown[];
	history: Array<{ at: number; used: number }>;
	requester: Requester;
	outage: boolean;
}

function upstash(startUsed = 0): Upstash {
	const provider: Upstash = {
		used: startUsed,
		limit: LIMIT,
		periodStartsAt: PERIOD_START,
		counted: {},
		refusedWrites: 0,
		refusedBytes: 0,
		sentBytes: 0,
		list: [],
		history: [],
		outage: false,
		requester: {
			async request<TResult>(req: UpstashRequest) {
				while (Date.now() >= provider.periodStartsAt + PERIOD) {
					provider.periodStartsAt += PERIOD;
					provider.used = 0;
				}
				const body = req.body as unknown[];
				const name = String(body[0]).toLowerCase();
				const bytes = JSON.stringify(body).length;
				provider.sentBytes += bytes;
				if (provider.outage) throw new TypeError('fetch failed');
				if (provider.used >= provider.limit && redisLaneOf(req) === 'write') {
					provider.refusedWrites++;
					provider.refusedBytes += bytes;
					throw new Error(`ERR max requests limit exceeded. Limit: ${provider.limit}, Usage: ${provider.used}`);
				}
				provider.used++;
				provider.counted[name] = (provider.counted[name] ?? 0) + 1;
				provider.history.push({ at: Date.now(), used: provider.used });
				return { result: execute(provider, name, body.slice(1)) as TResult };
			},
		},
	};
	return provider;
}

function execute(provider: Upstash, name: string, args: unknown[]): unknown {
	switch (name) {
		case 'rpush':
			provider.list.push(...args.slice(1).map((entry) => JSON.parse(String(entry))));
			return provider.list.length;
		case 'llen':
			return provider.list.length;
		case 'lpop': {
			const taken = provider.list.splice(0, Number(args[1]));
			return taken.length > 0 ? taken : null;
		}
		case 'ltrim': {
			const [start, stop] = [Number(args[1]), Number(args[2])];
			const from = start < 0 ? Math.max(provider.list.length + start, 0) : start;
			const to = stop < 0 ? provider.list.length + stop : stop;
			provider.list.splice(0, provider.list.length, ...provider.list.slice(from, to + 1));
			return 'OK';
		}
		default:
			return 1;
	}
}

function client(requester: Requester) {
	const send = (...body: unknown[]) => requester.request<unknown>({ body }).then((r) => r.result);
	return {
		rpush: (key: string, ...entries: unknown[]) =>
			send('rpush', key, ...entries.map((entry) => JSON.stringify(entry))) as Promise<number>,
		ltrim: (key: string, start: number, stop: number) => send('ltrim', key, start, stop),
		llen: (key: string) => send('llen', key) as Promise<number>,
		lpop: (key: string, count: number) => send('lpop', key, count),
		limiterHit: (key: string) => send('evalsha', 'limiter', 1, key),
	};
}

type Readings = (provider: Upstash) => ReserveReading | null;

const noReadings: Readings = () => null;

function delayedReadings(lagMs: number, everyMs = 5 * MINUTE): Readings {
	return (provider) => {
		const seenAt = Date.now() - lagMs;
		const observedAt = seenAt - (((seenAt % everyMs) + everyMs) % everyMs);
		const periodStartsAt =
			observedAt >= provider.periodStartsAt ? provider.periodStartsAt : provider.periodStartsAt - PERIOD;
		const known = provider.history.filter((h) => h.at <= observedAt && h.at >= periodStartsAt).at(-1);
		if (!known) return null;
		return {
			used: known.used,
			limit: provider.limit,
			periodStartsAt,
			resetsAt: periodStartsAt + PERIOD,
			observedAt,
		};
	};
}

interface Instance {
	redis: ReturnType<typeof client>;
	guard: RedisGuard;
	gauge: ReserveGauge;
	buffer: ListBuffer<{ key: string; requests: number }>;
	levels: Record<ReserveLevel, number>;
}

function instance(provider: Upstash, policy: ReservePolicy, readings: Readings = noReadings): Instance {
	const guard = createRedisGuard(
		() => Date.now(),
		() => {},
	);
	const redis = client(guard.wrap(provider.requester));
	const gauge = createReserveGauge({
		policy,
		signal: () => ({ reading: readings(provider), refused: guard.refusal() === 'quota' }),
	});
	const buffer = createListBuffer<{ key: string; requests: number }>({
		name: 'page-request buffer',
		key: 'analytics:page-requests:pending',
		pendingCap: PAGE_REQUEST_PENDING_CAP,
		backlogCap: PAGE_REQUEST_BUFFER_CAP,
		flushBatch: 500,
		unit: 'requests',
		weight: (entry) => entry.requests,
	});
	return { redis, guard, gauge, buffer, levels: { normal: 0, economy: 0, restricted: 0, essential: 0, exhausted: 0 } };
}

function on<T>(target: Instance, work: () => T): T {
	world.active = target;
	return work();
}

async function request(target: Instance, key: string): Promise<void> {
	world.active = target;
	await target.buffer.hold(
		key,
		() => ({ key, requests: 1 }),
		(held) => {
			held.requests++;
		},
	);
}

async function limiterHit(target: Instance): Promise<'ok' | 'local'> {
	try {
		await target.redis.limiterHit('rl:sign-in');
		return 'ok';
	} catch {
		return 'local';
	}
}

interface Traffic {
	requestsPerTick: number;
	distinctKeys: number;
	limiterEveryTicks?: number;
}

async function run(targets: Instance[], until: number, traffic: Traffic): Promise<void> {
	let n = 0;
	let tick = 0;
	while (Date.now() < until) {
		const limiterDue = traffic.limiterEveryTicks !== undefined && tick++ % traffic.limiterEveryTicks === 0;
		for (const target of targets) {
			for (let i = 0; i < traffic.requestsPerTick; i++) await request(target, `route-${n++ % traffic.distinctKeys}`);
			if (limiterDue) await limiterHit(target);
			target.levels[on(target, () => target.gauge.level()) as ReserveLevel] += TICK;
		}
		vi.setSystemTime(Date.now() + TICK);
	}
}

function lost(coverage: ListBufferCoverage): number {
	const d = coverage.droppedUnits;
	return d.pendingCap + d.unconfigured + d.unavailable + d.reserve;
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(PERIOD_START + 10 * DAY);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	if (!process.env.RESERVE_REPORT) vi.spyOn(console, 'info').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	world.active = null;
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('Redis-only analytics at each reserve level, driven by real readings', () => {
	const steadyAt: Record<Exclude<ReserveLevel, 'exhausted'>, number> = {
		normal: 0.1,
		economy: 0.85,
		restricted: 1.05,
		essential: 1.4,
	};

	it.each(
		Object.entries(steadyAt),
	)('%s: the projected share reaches it and spaces RPUSH to its cadence', async (level, share) => {
		const provider = upstash();
		const at = Date.now();
		const elapsed = at - PERIOD_START;
		const remaining = PERIOD - elapsed;
		const target = instance(provider, ON, () => ({
			used: Math.round((share * LIMIT * elapsed) / PERIOD),
			limit: LIMIT,
			periodStartsAt: PERIOD_START,
			resetsAt: PERIOD_START + PERIOD,
			observedAt: Date.now() - MINUTE,
		}));
		expect(remaining).toBeGreaterThan(0);
		await run([target], at + HOUR, { requestsPerTick: 3, distinctKeys: 20 });
		expect(on(target, () => target.gauge.level())).toBe(level);
		const expected = { normal: 120, economy: 30, restricted: 8, essential: 0 }[level];
		expect(provider.counted.rpush ?? 0).toBe(expected);
	});

	it('exhausted: a used-up reading writes nothing and drops what it holds, counted as reserve', async () => {
		const provider = upstash();
		const target = instance(provider, ON, () => ({
			used: LIMIT,
			limit: LIMIT,
			periodStartsAt: PERIOD_START,
			resetsAt: PERIOD_START + PERIOD,
			observedAt: Date.now(),
		}));
		await run([target], Date.now() + HOUR, { requestsPerTick: 3, distinctKeys: 20 });
		expect(on(target, () => target.gauge.level())).toBe('exhausted');
		expect(provider.counted.rpush ?? 0).toBe(0);
		const coverage = target.buffer.coverage();
		expect(coverage.writtenUnits).toBe(0);
		expect(coverage.heldUnits - coverage.droppedUnits.reserve).toBeLessThanOrEqual(3 * 3);
	});

	it('the reserve itself sends nothing to Upstash at any level', async () => {
		for (const level of RESERVE_LEVELS) {
			const provider = upstash(level === 'exhausted' ? LIMIT : 0);
			const target = instance(provider, ON);
			for (let i = 0; i < 1_000; i++) on(target, () => target.gauge.level());
			expect(provider.sentBytes).toBe(0);
		}
	});
});

describe('wide traffic: what spacing costs in recorded requests', () => {
	async function hourAt(share: number, distinctKeys: number) {
		const provider = upstash();
		const target = instance(provider, share < 0 ? OFF : ON, () => ({
			used: Math.round((share * LIMIT * (Date.now() - PERIOD_START)) / PERIOD),
			limit: LIMIT,
			periodStartsAt: PERIOD_START,
			resetsAt: PERIOD_START + PERIOD,
			observedAt: Date.now() - MINUTE,
		}));
		await run([target], Date.now() + HOUR, { requestsPerTick: 20, distinctKeys });
		const coverage = target.buffer.coverage();
		return { rpush: provider.counted.rpush ?? 0, lost: lost(coverage), held: coverage.heldUnits };
	}

	it('loses nothing to spacing while the keys one instance sees fit its key cap', async () => {
		for (const share of [-1, 0.85, 1.05]) expect((await hourAt(share, 150)).lost).toBe(0);
	});

	it('loses requests on new keys past the cap once spacing outlasts the key churn', async () => {
		const normal = await hourAt(-1, 2_000);
		const economy = await hourAt(0.85, 2_000);
		const restricted = await hourAt(1.05, 2_000);
		expect(normal.held).toBe(7_200);
		expect(normal.lost).toBe(0);
		expect(Math.abs(economy.lost - (7_200 - 30 * PAGE_REQUEST_PENDING_CAP))).toBeLessThanOrEqual(
			PAGE_REQUEST_PENDING_CAP,
		);
		expect(Math.abs(restricted.lost - (7_200 - 8 * PAGE_REQUEST_PENDING_CAP))).toBeLessThanOrEqual(
			PAGE_REQUEST_PENDING_CAP,
		);
	});
});

describe('missing, stale and unknown signals', () => {
	it('with no reading source and no refusal, an enabled reserve is normal and sends the same commands as off', async () => {
		const offProvider = upstash();
		const onProvider = upstash();
		await run([instance(offProvider, OFF)], Date.now() + 6 * HOUR, { requestsPerTick: 2, distinctKeys: 50 });
		vi.setSystemTime(PERIOD_START + 10 * DAY);
		await run([instance(onProvider, ON)], Date.now() + 6 * HOUR, { requestsPerTick: 2, distinctKeys: 50 });
		expect(onProvider.counted).toEqual(offProvider.counted);
	});

	it('a stopped reading source keeps its last level for an hour, then steps to the unknown level one hold at a time', async () => {
		const provider = upstash();
		const stoppedAt = Date.now() + 30 * MINUTE;
		const target = instance(provider, ON, () => ({
			used: Math.round((1.4 * LIMIT * (Math.min(Date.now(), stoppedAt) - PERIOD_START)) / PERIOD),
			limit: LIMIT,
			periodStartsAt: PERIOD_START,
			resetsAt: PERIOD_START + PERIOD,
			observedAt: Math.min(Date.now(), stoppedAt),
		}));
		await run([target], stoppedAt + HOUR, { requestsPerTick: 1, distinctKeys: 5 });
		expect(on(target, () => target.gauge.level())).toBe('essential');
		await run([target], Date.now() + 3 * ON.holdMs + MINUTE, { requestsPerTick: 1, distinctKeys: 5 });
		expect(on(target, () => target.gauge.level())).toBe('normal');
	});

	it('an unknown level of economy spaces every instance that has no reading, from its first request', async () => {
		const provider = upstash();
		const target = instance(provider, { ...ON, unknownLevel: 'economy' });
		await run([target], Date.now() + HOUR, { requestsPerTick: 1, distinctKeys: 5 });
		expect(target.levels.economy).toBe(HOUR);
		expect(provider.counted.rpush).toBe(30);
	});
});

describe('quota refusal with no reading source (refusal-only)', () => {
	async function overQuotaDay(policy: ReservePolicy, limiterEveryTicks?: number) {
		const provider = upstash(LIMIT);
		const target = instance(provider, policy);
		await run([target], Date.now() + DAY, { requestsPerTick: 1, distinctKeys: 20, limiterEveryTicks });
		const coverage = target.buffer.coverage();
		return { provider, target, coverage };
	}

	it('stops the probing RPUSH the guard alone sends after every cool-down', async () => {
		const off = await overQuotaDay(OFF, 0);
		const withReserve = await overQuotaDay(ON, 0);
		expect(off.provider.refusedWrites).toBe(26);
		expect(withReserve.provider.refusedWrites).toBe(1);
		expect(withReserve.provider.refusedBytes).toBeLessThan(off.provider.refusedBytes / 20);
		expect(withReserve.coverage.writtenUnits).toBe(0);
		expect(off.coverage.writtenUnits).toBe(0);
	});

	it('counts no extra command either way: refused writes are not counted, and reads stay unaffected', async () => {
		const off = await overQuotaDay(OFF, 0);
		const withReserve = await overQuotaDay(ON, 0);
		expect(off.provider.used).toBe(LIMIT);
		expect(withReserve.provider.used).toBe(LIMIT);
	});

	it('leaves the limiter path exactly as the guard alone does', async () => {
		const off = await overQuotaDay(OFF, 1);
		const withReserve = await overQuotaDay(ON, 1);
		expect(withReserve.provider.counted).toEqual(off.provider.counted);
		expect(withReserve.target.guard.counts().refusedLocally).toBeGreaterThan(0);
	});

	it('never heals by itself: analytics sends no probe, so a reset is seen only through another writer', async () => {
		const provider = upstash(LIMIT);
		const lonely = instance(provider, ON);
		vi.setSystemTime(PERIOD_START + PERIOD - HOUR);
		await run([lonely], PERIOD_START + PERIOD + DAY, { requestsPerTick: 1, distinctKeys: 20 });
		expect(Date.now()).toBeGreaterThan(PERIOD_START + PERIOD);
		expect(on(lonely, () => lonely.gauge.level())).toBe('exhausted');
		expect(provider.counted.rpush ?? 0).toBe(0);

		const other = upstash(LIMIT);
		const busy = instance(other, ON);
		vi.setSystemTime(PERIOD_START + PERIOD - HOUR);
		await run([busy], PERIOD_START + PERIOD + DAY, { requestsPerTick: 1, distinctKeys: 20, limiterEveryTicks: 60 });
		expect(on(busy, () => busy.gauge.level())).toBe('normal');
		expect(other.counted.rpush).toBeGreaterThan(2_000);
	});
});

describe('recovery and oscillation', () => {
	it('after a heal through another writer, steps exhausted → normal in 45 min, one level per hold', async () => {
		const provider = upstash(LIMIT);
		const target = instance(provider, ON);
		await run([target], Date.now() + 2 * HOUR, { requestsPerTick: 1, distinctKeys: 20, limiterEveryTicks: 1 });
		expect(on(target, () => target.gauge.level())).toBe('exhausted');
		provider.limit = 2 * LIMIT;
		const healAt = Date.now() + HOUR;
		const started = Date.now();
		await run([target], healAt + 2 * HOUR, { requestsPerTick: 1, distinctKeys: 20, limiterEveryTicks: 1 });
		expect(on(target, () => target.gauge.level())).toBe('normal');
		expect(target.levels.essential).toBeLessThanOrEqual(ON.holdMs + TICK);
		expect(target.levels.restricted).toBeLessThanOrEqual(ON.holdMs + TICK);
		expect(target.levels.economy).toBeLessThanOrEqual(ON.holdMs + TICK);
		expect(provider.counted.rpush).toBeGreaterThan(
			(Date.now() - started - HOUR - 45 * MINUTE) / BOT_HIT_WRITE_INTERVAL_MS,
		);
	});

	it('a refusal that heals and returns every 20 min changes level a bounded number of times', async () => {
		const provider = upstash();
		const target = instance(provider, ON);
		const end = Date.now() + DAY;
		let phase = 0;
		while (Date.now() < end) {
			provider.limit = phase++ % 2 === 0 ? provider.used : provider.used + 10_000;
			await run([target], Date.now() + 20 * MINUTE, { requestsPerTick: 1, distinctKeys: 20, limiterEveryTicks: 1 });
		}
		expect(target.gauge.transitions()).toBeLessThanOrEqual(72);
		expect(target.levels.normal).toBe(0);
	});

	it('readings wandering ±5 % around the economy threshold change the level once, not each time', async () => {
		const provider = upstash();
		let wobble = 0;
		const target = instance(provider, ON, () => {
			const share = 0.8 + (wobble++ % 2 === 0 ? 0.05 : -0.05);
			return {
				used: Math.round((share * LIMIT * (Date.now() - PERIOD_START)) / PERIOD),
				limit: LIMIT,
				periodStartsAt: PERIOD_START,
				resetsAt: PERIOD_START + PERIOD,
				observedAt: Date.now(),
			};
		});
		await run([target], Date.now() + DAY, { requestsPerTick: 1, distinctKeys: 20 });
		expect(target.gauge.transitions()).toBe(1);
	});
});

describe('period reset', () => {
	it('a forecast reserve exhausted by a reading sends nothing, then reaches normal 45 min after the reset', async () => {
		const provider = upstash();
		provider.used = LIMIT;
		provider.history.push({ at: Date.now(), used: LIMIT });
		vi.setSystemTime(PERIOD_START + PERIOD - 2 * HOUR);
		const target = instance(provider, ON, delayedReadings(15 * MINUTE));
		await run([target], PERIOD_START + PERIOD, { requestsPerTick: 1, distinctKeys: 20 });
		expect(target.levels.exhausted).toBe(2 * HOUR);
		expect(provider.refusedWrites).toBe(0);
		await run([target], PERIOD_START + PERIOD + 45 * MINUTE - TICK, { requestsPerTick: 1, distinctKeys: 20 });
		expect(on(target, () => target.gauge.level())).not.toBe('normal');
		await run([target], PERIOD_START + PERIOD + 2 * HOUR, { requestsPerTick: 1, distinctKeys: 20 });
		expect(on(target, () => target.gauge.level())).toBe('normal');
		expect(provider.used).toBeGreaterThan(0);
		expect(provider.used).toBeLessThan(2 * 120);
	});
});

describe('instance churn', () => {
	async function churn(policy: ReservePolicy) {
		const provider = upstash(LIMIT);
		const lifetimes: Instance[] = [];
		const end = Date.now() + DAY;
		while (Date.now() < end) {
			const target = instance(provider, policy);
			lifetimes.push(target);
			await run([target], Date.now() + 15 * MINUTE, { requestsPerTick: 1, distinctKeys: 20, limiterEveryTicks: 6 });
		}
		return { provider, instances: lifetimes.length };
	}

	it('every new instance relearns the refusal with a refused write and probes once after its cool-down, with or without the reserve', async () => {
		const off = await churn(OFF);
		const withReserve = await churn(ON);
		expect(withReserve.instances).toBe(96);
		expect(withReserve.provider.refusedWrites).toBe(off.provider.refusedWrites);
		expect(withReserve.provider.refusedWrites).toBe(96 * 2);
	});
});

describe('flush jobs are not spaced by the reserve', () => {
	async function flushAt(level: 'normal' | 'exhausted') {
		const provider = upstash();
		provider.list.push(...Array.from({ length: 1_200 }, (_, i) => ({ key: `r${i}`, requests: 1 })));
		if (level === 'exhausted') provider.used = provider.limit;
		const target = instance(provider, ON);
		let stored = 0;
		await on(target, () =>
			target.buffer
				.flush(async (entries) => {
					stored += entries.length;
					return 0;
				})
				.catch(() => 0),
		);
		return { counted: { ...provider.counted }, refused: provider.refusedWrites, stored };
	}

	it('drains with LLEN plus one LPOP per 500 at normal', async () => {
		const normal = await flushAt('normal');
		expect(normal.counted).toEqual({ llen: 1, lpop: 3 });
		expect(normal.stored).toBe(1_200);
	});

	it('still spends a counted LLEN over quota, then the guard stops the LPOP after one refusal', async () => {
		const exhausted = await flushAt('exhausted');
		expect(exhausted.counted).toEqual({ llen: 1 });
		expect(exhausted.refused).toBe(1);
		expect(exhausted.stored).toBe(0);
	});
});

describe('an outage is not a quota refusal', () => {
	it('keeps the level normal while Upstash is unreachable: the guard handles it, the reserve does not move', async () => {
		const provider = upstash();
		provider.outage = true;
		const target = instance(provider, ON);
		await run([target], Date.now() + HOUR, { requestsPerTick: 1, distinctKeys: 20 });
		expect(target.levels.normal).toBe(HOUR);
		expect(target.buffer.coverage().droppedUnits.reserve).toBe(0);
	});

	it('writes at the normal cadence once Upstash answers again', async () => {
		const provider = upstash();
		provider.outage = true;
		const target = instance(provider, ON);
		await run([target], Date.now() + HOUR, { requestsPerTick: 1, distinctKeys: 20 });
		provider.outage = false;
		const before = provider.counted.rpush ?? 0;
		await run([target], Date.now() + 2 * HOUR, { requestsPerTick: 1, distinctKeys: 20 });
		expect((provider.counted.rpush ?? 0) - before).toBeGreaterThanOrEqual(
			(2 * HOUR) / BOT_HIT_WRITE_INTERVAL_MS - 2 * 60,
		);
	});
});

describe('commands and data loss against the default', () => {
	async function day(
		policy: ReservePolicy,
		setup: { used: number; startAt: number; limiterEveryTicks?: number; readings?: Readings },
	) {
		vi.setSystemTime(setup.startAt);
		const provider = upstash(setup.used);
		provider.history.push({ at: setup.startAt - HOUR, used: setup.used });
		const target = instance(provider, policy, setup.readings);
		await run([target], setup.startAt + DAY, {
			requestsPerTick: 1,
			distinctKeys: 20,
			limiterEveryTicks: setup.limiterEveryTicks,
		});
		const coverage = target.buffer.coverage();
		return {
			counted: Object.values(provider.counted).reduce((a, b) => a + b, 0),
			rpush: provider.counted.rpush ?? 0,
			refusedWrites: provider.refusedWrites,
			refusedKB: Math.round(provider.refusedBytes / 102.4) / 10,
			recorded: coverage.writtenUnits,
			held: coverage.heldUnits,
			transitions: target.gauge.transitions(),
		};
	}

	it('quantifies refusal-only and forecast operation per instance-day', async () => {
		const midPeriod = PERIOD_START + 10 * DAY;
		const beforeReset = PERIOD_START + PERIOD - HOUR;
		const cases = {
			fits: { used: 0, startAt: midPeriod },
			overQuota: { used: LIMIT, startAt: midPeriod },
			overQuotaWithLimiter: { used: LIMIT, startAt: midPeriod, limiterEveryTicks: 60 },
			acrossResetAnalyticsOnly: { used: LIMIT, startAt: beforeReset },
			acrossResetWithLimiter: { used: LIMIT, startAt: beforeReset, limiterEveryTicks: 60 },
		};
		const report: Record<string, { off: Awaited<ReturnType<typeof day>>; on: Awaited<ReturnType<typeof day>> }> = {};
		for (const [name, setup] of Object.entries(cases)) {
			report[name] = { off: await day(OFF, setup), on: await day(ON, setup) };
		}
		const forecast = {
			used: Math.round(0.97 * LIMIT),
			startAt: PERIOD_START + PERIOD - 2 * DAY,
			readings: delayedReadings(15 * MINUTE),
		};
		report.forecastNearLimit = { off: await day(OFF, forecast), on: await day(ON, forecast) };
		if (process.env.RESERVE_REPORT) console.info(JSON.stringify(report, null, 1));

		expect(report.fits.on).toEqual(report.fits.off);
		expect(report.overQuota.off.refusedWrites).toBe(26);
		expect(report.overQuota.on.refusedWrites).toBe(1);
		expect(report.overQuota.on.counted).toBe(report.overQuota.off.counted);
		expect(report.acrossResetAnalyticsOnly.off.recorded).toBeGreaterThan(
			0.9 * report.acrossResetAnalyticsOnly.off.held,
		);
		expect(report.acrossResetAnalyticsOnly.on.recorded).toBe(0);
		expect(report.acrossResetWithLimiter.on.recorded).toBeGreaterThan(0.9 * report.acrossResetWithLimiter.on.held);
		expect(report.forecastNearLimit.on.rpush).toBeLessThan(report.forecastNearLimit.off.rpush / 10);
		expect(forecast.used + 2 * report.forecastNearLimit.off.counted).toBeLessThan(LIMIT);
	});
});
