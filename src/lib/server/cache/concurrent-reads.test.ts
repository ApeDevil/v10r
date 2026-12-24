import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', async (importOriginal) => ({
	...(await importOriginal<typeof import('$app/env/private')>()),
	UPSTASH_REDIS_REST_URL: 'https://redis.test',
	UPSTASH_REDIS_REST_TOKEN: 'token',
}));
vi.mock('#lib/server/platform/after-response.ts', () => ({ deferAfterResponse: vi.fn() }));

const VALUE = 'x'.repeat(8 * 1024);

/** Upstash's REST endpoint as the real client meets it, counting what crosses the network. */
function upstash() {
	const entries = new Map<string, string>();
	const moved = { requests: 0, commands: [] as string[], responseBytes: 0 };
	let refusing = false;
	const encode = (stored: string | undefined) => (stored === undefined ? null : Buffer.from(stored).toString('base64'));

	function answer([name, ...args]: string[]): unknown {
		moved.commands.push(name);
		if (name === 'get') return encode(entries.get(args[0]));
		if (name === 'mget') return args.map((key) => encode(entries.get(key)));
		if (name === 'set') return entries.set(args[0], args[1]) && 'OK';
		throw new Error(`unexpected command ${name}`);
	}

	return {
		moved,
		refuse(next: boolean) {
			refusing = next;
		},
		forget: () => Object.assign(moved, { requests: 0, commands: [], responseBytes: 0 }),
		async fetch(_url: string, init: RequestInit): Promise<Response> {
			moved.requests++;
			await new Promise((resolve) => setTimeout(resolve, 5));
			const body = refusing
				? JSON.stringify({ error: 'ERR max requests limit exceeded' })
				: JSON.stringify({ result: answer(JSON.parse(String(init.body)).map(String)) });
			moved.responseBytes += body.length;
			return new Response(body, { status: refusing ? 400 : 200 });
		},
	};
}

/** A fresh process: its own memory and in-flight work, the same Redis. */
async function startInstance() {
	vi.resetModules();
	return import('./index');
}

let server: ReturnType<typeof upstash>;

beforeEach(() => {
	server = upstash();
	vi.stubGlobal('fetch', server.fetch);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

async function warmRedis(ids: string[]) {
	const writer = await startInstance();
	const policy = writer.definePolicy({ namespace: 'report', ttl: 60, scope: 'shared' });
	for (const id of ids) await writer.writeTiered(policy, writer.cacheKey(policy, { id }), `${id}:${VALUE}`);
	server.forget();
	return policy;
}

const neverCompute = async (): Promise<string> => {
	throw new Error('the value is stored');
};

describe('concurrent reads across the network', () => {
	it('moves one stored value once for 50 equal readers on a cold instance', async () => {
		const policy = await warmRedis(['a']);
		const { readThrough } = await startInstance();

		const reads = await Promise.all(Array.from({ length: 50 }, () => readThrough(policy, { id: 'a' }, neverCompute)));

		expect(reads.every((read) => read.value === `a:${VALUE}` && read.tier === 'shared')).toBe(true);
		expect(server.moved.commands).toEqual(['mget']);
		expect(server.moved.requests).toBe(1);
		expect(server.moved.responseBytes).toBeLessThan(2 * VALUE.length);
	});

	it('looks an absent value up once and computes it once for 50 equal readers', async () => {
		const policy = await warmRedis([]);
		const { readThrough } = await startInstance();
		const compute = vi.fn(async () => 'computed');

		await Promise.all(Array.from({ length: 50 }, () => readThrough(policy, { id: 'a' }, compute)));

		expect(compute).toHaveBeenCalledTimes(1);
		expect(server.moved.commands).toEqual(['mget', 'set']);
	});

	it('asks for different values in one command and gives each reader its own', async () => {
		const policy = await warmRedis(['a', 'b', 'd']);
		const { readThrough } = await startInstance();
		const compute = vi.fn(async () => 'computed');

		const reads = await Promise.all(['a', 'b', 'c', 'd'].map((id) => readThrough(policy, { id }, compute)));

		expect(reads.map((read) => read.value)).toEqual([`a:${VALUE}`, `b:${VALUE}`, 'computed', `d:${VALUE}`]);
		expect(compute).toHaveBeenCalledTimes(1);
		expect(server.moved.commands).toEqual(['mget', 'set']);
	});

	it('keeps owners apart when their reads share a request', async () => {
		const writer = await startInstance();
		const inbox = writer.definePolicy({ namespace: 'inbox', ttl: 60, scope: 'per-user' });
		const owners = ['ada', 'bob', 'cleo'];
		for (const owner of owners.slice(0, 2)) {
			await writer.writeTiered(inbox, writer.cacheKey(inbox, { id: 'unread', owner }), `for ${owner}`);
		}
		server.forget();
		const { readThrough } = await startInstance();

		const reads = await Promise.all(
			[...owners, ...owners].map((owner) =>
				readThrough(inbox, { id: 'unread', owner }, async () => `computed for ${owner}`),
			),
		);

		const expected = ['for ada', 'for bob', 'computed for cleo'];
		expect(reads.map((read) => read.value)).toEqual([...expected, ...expected]);
		expect(server.moved.commands).toEqual(['mget', 'set']);
	});

	it('splits a burst of different keys at the batch bound', async () => {
		const { definePolicy, readThrough } = await startInstance();
		const { SHARED_READ_MAX_KEYS } = await import('./tiered');
		const policy = definePolicy({ namespace: 'report', ttl: 60, scope: 'shared' });
		const ids = Array.from({ length: SHARED_READ_MAX_KEYS + 1 }, (_, i) => `k${i}`);

		const reads = await Promise.all(ids.map((id) => readThrough(policy, { id }, async () => id)));

		expect(reads.map((read) => read.value)).toEqual(ids);
		expect(server.moved.commands.filter((name) => name === 'mget')).toHaveLength(2);
	});

	it('turns a refused batch into misses for its readers only, and asks again afterwards', async () => {
		const policy = await warmRedis(['a', 'b']);
		const { readThrough, resumeRedis, clearLocalCache } = await startInstance();
		server.refuse(true);

		const during = await Promise.all(['a', 'b'].map((id) => readThrough(policy, { id }, async () => `new ${id}`)));
		expect(during.map((read) => read.value)).toEqual(['new a', 'new b']);

		server.refuse(false);
		resumeRedis();
		clearLocalCache();
		const after = await Promise.all(['a', 'b'].map((id) => readThrough(policy, { id }, neverCompute)));
		expect(after.map((read) => read.value)).toEqual([`a:${VALUE}`, `b:${VALUE}`]);
	});
});

describe('a reader that gives up', () => {
	const pending = () => {
		let finish!: (value: string) => void;
		const promise = new Promise<string>((resolve) => {
			finish = resolve;
		});
		return { promise, finish };
	};

	it('leaves alone: the others still get the value the first reader started', async () => {
		const policy = await warmRedis([]);
		const { readThrough } = await startInstance();
		const upstream = pending();
		let work: AbortSignal | undefined;
		const compute = vi.fn((signal: AbortSignal) => {
			work = signal;
			return upstream.promise;
		});
		const first = new AbortController();

		const left = readThrough(policy, { id: 'a' }, compute, first.signal);
		const kept = readThrough(policy, { id: 'a' }, compute, new AbortController().signal);
		await vi.waitFor(() => expect(compute).toHaveBeenCalled());
		first.abort(new Error('budget spent'));

		await expect(left).rejects.toThrow('budget spent');
		expect(work?.aborted).toBe(false);
		upstream.finish('value');
		await expect(kept).resolves.toMatchObject({ value: 'value', tier: 'origin' });
		expect(compute).toHaveBeenCalledTimes(1);
	});

	it('stops the work when the last one leaves, and the next reader starts fresh', async () => {
		const policy = await warmRedis([]);
		const { readThrough } = await startInstance();
		let work: AbortSignal | undefined;
		const hanging = vi.fn((signal: AbortSignal) => {
			work = signal;
			return new Promise<string>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
		});
		const readers = [new AbortController(), new AbortController()];

		const reads = readers.map(({ signal }) => readThrough(policy, { id: 'a' }, hanging, signal));
		await vi.waitFor(() => expect(hanging).toHaveBeenCalled());
		for (const reader of readers) reader.abort(new Error('gone'));

		const settled = await Promise.allSettled(reads);
		expect(settled.map((read) => read.status)).toEqual(['rejected', 'rejected']);
		expect(work?.aborted).toBe(true);
		await expect(readThrough(policy, { id: 'a' }, async () => 'fresh')).resolves.toMatchObject({ value: 'fresh' });
	});

	it('never starts the work when everyone left during the lookup', async () => {
		const policy = await warmRedis([]);
		const { readThrough, inFlightCount } = await startInstance();
		const compute = vi.fn(async () => 'value');
		const reader = new AbortController();

		const read = readThrough(policy, { id: 'a' }, compute, reader.signal);
		reader.abort(new Error('gone'));
		await expect(read).rejects.toThrow('gone');
		await vi.waitFor(() => expect(server.moved.responseBytes).toBeGreaterThan(0));
		await new Promise((resolve) => setTimeout(resolve, 5));

		expect(compute).not.toHaveBeenCalled();
		expect(inFlightCount()).toBe(0);
	});
});
