import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const upstash = vi.hoisted(() => {
	const list: unknown[] = [];
	const commands: string[] = [];
	const state = { suspendedUntil: 0, refuse: null as Error | null, takeDelay: null as Promise<void> | null };
	const issue = (name: string) => {
		commands.push(name);
		if (state.refuse) throw state.refuse;
	};
	const redis = {
		rpush: vi.fn(async (_key: string, ...entries: unknown[]) => {
			issue('RPUSH');
			list.push(...entries.map((e) => JSON.parse(JSON.stringify(e))));
			return list.length;
		}),
		ltrim: vi.fn(async (_key: string, start: number, stop: number) => {
			issue('LTRIM');
			const from = start < 0 ? Math.max(list.length + start, 0) : start;
			const to = stop < 0 ? list.length + stop : stop;
			list.splice(0, list.length, ...list.slice(from, to + 1));
		}),
		llen: vi.fn(async () => {
			issue('LLEN');
			return list.length;
		}),
		lpop: vi.fn(async (_key: string, count: number) => {
			issue('LPOP');
			const taken = list.splice(0, count);
			if (state.takeDelay) await state.takeDelay;
			return taken.length > 0 ? taken : null;
		}),
	};
	return { list, commands, state, redis };
});
vi.mock('#lib/server/cache/index.ts', () => ({
	redis: upstash.redis,
	redisSuspendedUntil: () => (upstash.state.suspendedUntil > Date.now() ? upstash.state.suspendedUntil : null),
}));

import { BOT_HIT_FULL_BACKLOG_INTERVAL_MS, BOT_HIT_WRITE_INTERVAL_MS } from './config.ts';
import { createListBuffer, type ListBuffer } from './list-buffer.ts';

interface Counted {
	key: string;
	n: number;
}

function instance(
	overrides: { pendingCap?: number; backlogCap?: number; flushBatch?: number } = {},
): ListBuffer<Counted> {
	return createListBuffer<Counted>({
		name: 'test buffer',
		key: 'test:pending',
		pendingCap: overrides.pendingCap ?? 10,
		backlogCap: overrides.backlogCap ?? 1_000,
		flushBatch: overrides.flushBatch ?? 100,
		unit: 'units',
		weight: (entry) => entry.n,
	});
}

const count = (buffer: ListBuffer<Counted>, key: string) =>
	buffer.hold(
		key,
		() => ({ key, n: 1 }),
		(held) => {
			held.n++;
		},
	);

const unitsIn = (entries: unknown[]) => entries.reduce<number>((sum, e) => sum + (e as Counted).n, 0);

describe('list buffer lifecycle', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
		upstash.list.length = 0;
		upstash.commands.length = 0;
		upstash.state.suspendedUntil = 0;
		upstash.state.refuse = null;
		upstash.state.takeDelay = null;
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('takes a batch off the list once, so two concurrent flushes never store it twice', async () => {
		for (let n = 0; n < 250; n++) upstash.list.push({ key: `k${n}`, n: 1 });
		const stored: unknown[] = [];
		const store = async (entries: unknown[]) => {
			stored.push(...entries);
			return 0;
		};
		const [a, b] = await Promise.all([instance().flush(store), instance().flush(store)]);
		expect(a + b).toBe(250);
		expect(stored).toHaveLength(250);
		expect(new Set(stored.map((e) => (e as Counted).key)).size).toBe(250);
		expect(upstash.list).toHaveLength(0);
	});

	it('spends one command per batch while draining, plus the length read', async () => {
		for (let n = 0; n < 250; n++) upstash.list.push({ key: `k${n}`, n: 1 });
		await instance().flush(async () => 0);
		expect(upstash.commands).toEqual(['LLEN', 'LPOP', 'LPOP', 'LPOP']);
	});

	it('returns a batch whose store failed, and stores it once when the database is back', async () => {
		for (let n = 0; n < 5; n++) upstash.list.push({ key: `k${n}`, n: 2 });
		const buffer = instance();
		await expect(
			buffer.flush(async () => {
				throw new Error('Neon unavailable');
			}),
		).rejects.toThrow('Neon unavailable');
		expect(unitsIn(upstash.list)).toBe(10);

		const stored: unknown[] = [];
		await buffer.flush(async (entries) => {
			stored.push(...entries);
			return 0;
		});
		expect(unitsIn(stored)).toBe(10);
		expect(buffer.coverage().droppedEntries.lostAfterTake).toBe(0);
	});

	it('counts a batch as lost only when its store and its return both fail', async () => {
		for (let n = 0; n < 5; n++) upstash.list.push({ key: `k${n}`, n: 1 });
		const buffer = instance();
		upstash.redis.rpush.mockRejectedValueOnce(new Error('ERR max requests limit exceeded'));
		await expect(
			buffer.flush(async () => {
				throw new Error('Neon unavailable');
			}),
		).rejects.toThrow();
		expect(buffer.coverage().droppedEntries.lostAfterTake).toBe(5);
	});

	it('stops a flush after the batches a full backlog can hold, even while writers keep pushing', async () => {
		const buffer = instance({ backlogCap: 300, flushBatch: 100 });
		for (let n = 0; n < 300; n++) upstash.list.push({ key: `k${n}`, n: 1 });
		const flushed = await buffer.flush(async (entries) => {
			upstash.list.push(...entries.map((e) => ({ ...(e as Counted) })));
			return 0;
		});
		expect(flushed).toBe(400);
		expect(upstash.commands.filter((c) => c === 'LPOP')).toHaveLength(4);
	});

	it('stops taking batches at the deadline', async () => {
		for (let n = 0; n < 500; n++) upstash.list.push({ key: `k${n}`, n: 1 });
		const flushed = await instance().flush(async () => {
			vi.setSystemTime(Date.now() + 5_000);
			return 0;
		}, 9_000);
		expect(flushed).toBe(200);
		expect(upstash.list).toHaveLength(300);
	});

	it('drops the oldest past the backlog cap and counts them', async () => {
		const buffer = instance({ backlogCap: 100 });
		for (let n = 0; n < 130; n++) upstash.list.push({ key: `k${n}`, n: 1 });
		await buffer.flush(async () => 0);
		expect(buffer.coverage().droppedEntries.backlogCap).toBe(30);
	});

	it('counts malformed entries the store skipped', async () => {
		upstash.list.push({ key: 'a', n: 1 }, 'garbage');
		const buffer = instance();
		await buffer.flush(async (entries) => entries.filter((e) => typeof e === 'string').length);
		expect(buffer.coverage().droppedEntries.malformed).toBe(1);
	});

	it('holds what it counted while Redis is suspended and writes it with one command afterwards', async () => {
		const buffer = instance();
		upstash.state.suspendedUntil = Date.now() + 600_000;
		for (let n = 0; n < 1_000; n++) await count(buffer, 'route');
		expect(upstash.commands).toEqual([]);

		vi.setSystemTime(upstash.state.suspendedUntil + 1);
		await count(buffer, 'route');
		expect(upstash.commands).toEqual(['RPUSH']);
		expect(unitsIn(upstash.list)).toBe(1_001);
		expect(buffer.coverage()).toMatchObject({ heldUnits: 1_001, writtenUnits: 1_001 });
	});

	it('keeps a failed write for one more attempt, then drops it and says how much', async () => {
		const buffer = instance();
		upstash.state.refuse = new Error('fetch failed');
		await count(buffer, 'a');
		expect(upstash.list).toHaveLength(0);

		vi.setSystemTime(Date.now() + BOT_HIT_WRITE_INTERVAL_MS);
		await count(buffer, 'b');
		expect(buffer.coverage().droppedUnits.unavailable).toBe(1);

		upstash.state.refuse = null;
		vi.setSystemTime(Date.now() + BOT_HIT_WRITE_INTERVAL_MS);
		await count(buffer, 'c');
		expect((upstash.list as Counted[]).map((e) => e.key)).toEqual(['b', 'c']);
		expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('1 units not recorded'));
	});

	it('bounds commands per instance under a crawl, whatever its size', async () => {
		const instances = Array.from({ length: 8 }, () => instance({ pendingCap: 50, backlogCap: 100_000 }));
		const minutes = 10;
		for (let second = 0; second < minutes * 60; second++) {
			vi.setSystemTime(new Date('2026-12-13T10:00:00Z').getTime() + second * 1_000);
			for (const [i, buffer] of instances.entries()) {
				for (let r = 0; r < 5; r++) await count(buffer, `/route-${(second + i + r) % 40}`);
			}
		}
		const writes = upstash.commands.filter((c) => c === 'RPUSH').length;
		expect(writes).toBeLessThanOrEqual(instances.length * (minutes * 2 + 1));
		const written = instances.reduce((sum, b) => sum + b.coverage().writtenUnits, 0);
		expect(unitsIn(upstash.list)).toBe(written);
		expect(written).toBeGreaterThan(instances.length * (minutes - 1) * 60 * 5);
		expect(instances.every((b) => b.coverage().droppedUnits.pendingCap === 0)).toBe(true);
	});

	it('writes rarely once the backlog is full', async () => {
		const buffer = instance({ backlogCap: 1 });
		upstash.list.push({ key: 'old', n: 1 });
		await count(buffer, 'a');
		expect(upstash.commands).toEqual(['RPUSH', 'LTRIM']);

		vi.setSystemTime(Date.now() + BOT_HIT_WRITE_INTERVAL_MS * 2);
		await count(buffer, 'b');
		expect(upstash.commands.filter((c) => c === 'RPUSH')).toHaveLength(1);

		vi.setSystemTime(Date.now() + BOT_HIT_FULL_BACKLOG_INTERVAL_MS);
		await count(buffer, 'c');
		expect(upstash.commands.filter((c) => c === 'RPUSH')).toHaveLength(2);
	});
});
