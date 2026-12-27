import { vi } from 'vitest';

export type RedisFault = 'none' | 'all' | 'writes';

interface PipelineFake {
	incr(key: string): PipelineFake;
	expire(key: string, seconds: number, option?: string): PipelineFake;
	exec(): Promise<unknown[]>;
}

/** One Redis as several instances see it: NX, EX and a clock that follows `Date.now()`. */
export function createSharedRedis() {
	const entries = new Map<string, { value: string; expiresAt: number }>();
	const commands: string[] = [];
	let fault: RedisFault = 'none';

	function send(name: string, writes: boolean): void {
		commands.push(name);
		if (fault === 'all' || (fault === 'writes' && writes)) throw new Error('ERR write refused');
	}
	function live(key: string) {
		const entry = entries.get(key);
		if (entry && Date.now() >= entry.expiresAt) entries.delete(key);
		return entries.get(key);
	}
	function increment(key: string): number {
		const entry = live(key);
		const count = Number(entry?.value ?? 0) + 1;
		entries.set(key, { value: String(count), expiresAt: entry?.expiresAt ?? Number.POSITIVE_INFINITY });
		return count;
	}
	function expire(key: string, seconds: number, option?: string): number {
		const entry = live(key);
		if (!entry || (option === 'NX' && entry.expiresAt !== Number.POSITIVE_INFINITY)) return 0;
		entry.expiresAt = Date.now() + seconds * 1000;
		return 1;
	}

	const stored = (key: string) => {
		const entry = live(key);
		return entry ? JSON.parse(entry.value) : null;
	};

	return {
		commands,
		fail(next: RedisFault) {
			fault = next;
		},
		ttlSeconds(key: string): number | null {
			const entry = live(key);
			return entry ? (entry.expiresAt - Date.now()) / 1000 : null;
		},
		async get(key: string) {
			send('get', false);
			return stored(key);
		},
		async mget(...keys: string[]) {
			send('mget', false);
			return keys.map(stored);
		},
		async set(key: string, value: unknown, options: { nx?: boolean; ex?: number } = {}) {
			send('set', true);
			if (options.ex !== undefined && (!Number.isInteger(options.ex) || options.ex <= 0)) {
				throw new Error("ERR invalid expire time in 'set' command");
			}
			if (options.nx && live(key)) return null;
			const expiresAt = options.ex === undefined ? Number.POSITIVE_INFINITY : Date.now() + options.ex * 1000;
			entries.set(key, { value: JSON.stringify(value), expiresAt });
			return 'OK';
		},
		async del(key: string) {
			send('del', true);
			return entries.delete(key) ? 1 : 0;
		},
		async incr(key: string) {
			send('incr', true);
			return increment(key);
		},
		async expire(key: string, seconds: number, option?: string) {
			send('expire', true);
			return expire(key, seconds, option);
		},
		pipeline(): PipelineFake {
			const queued: Array<() => unknown> = [];
			const chain: PipelineFake = {
				incr(key: string) {
					queued.push(() => {
						send('incr', true);
						return increment(key);
					});
					return chain;
				},
				expire(key: string, seconds: number, option?: string) {
					queued.push(() => {
						send('expire', true);
						return expire(key, seconds, option);
					});
					return chain;
				},
				exec: async () => queued.map((run) => run()),
			};
			return chain;
		},
	};
}

export type SharedRedis = ReturnType<typeof createSharedRedis>;

/** A fresh module graph, so its local tier and in-flight map belong to one instance. */
export async function startCacheInstance(redis: SharedRedis | null) {
	vi.resetModules();
	const tail: Array<() => Promise<unknown>> = [];
	vi.doMock('#lib/server/cache/client.ts', () => ({ redis }));
	vi.doMock('#lib/server/platform/after-response.ts', () => ({
		deferAfterResponse: (_label: string, work: () => Promise<unknown>) => tail.push(work),
	}));
	const [tiered, swr, singleflight, withdrawable] = await Promise.all([
		import('./tiered'),
		import('./swr'),
		import('./singleflight'),
		import('./withdrawable'),
	]);
	return {
		...tiered,
		...swr,
		...singleflight,
		...withdrawable,
		async settleTail() {
			await Promise.allSettled(tail.splice(0).map((work) => work()));
		},
	};
}
