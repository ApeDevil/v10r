import { describe, expect, it, vi } from 'vitest';
import { keepOnly, runtimeFile } from './runtime-store.ts';
import { VOICE_CACHE } from './voice-store.ts';

const BASE = 'https://v10r.test/';

function memoryCaches(failPut = false) {
	const stores = new Map<string, Map<string, Response>>();
	const key = (request: RequestInfo | URL) =>
		new URL(String(request instanceof Request ? request.url : request), BASE).href;
	const open = async (name: string) => {
		const entries = stores.get(name) ?? new Map<string, Response>();
		stores.set(name, entries);
		return {
			async match(request: RequestInfo | URL) {
				return entries.get(key(request))?.clone();
			},
			async put(request: RequestInfo | URL, response: Response) {
				if (failPut) throw new DOMException('quota', 'QuotaExceededError');
				entries.set(key(request), response);
			},
			async keys() {
				return [...entries.keys()].map((url) => new Request(url));
			},
			async delete(request: RequestInfo | URL) {
				return entries.delete(key(request));
			},
		} as unknown as Cache;
	};
	return {
		stores,
		caches: { open, has: async (name: string) => stores.has(name) } as unknown as CacheStorage,
	};
}

const FILE = { name: 'runtime', url: '/_app/immutable/workers/assets/ort-wasm-simd-threaded-abc.wasm', maxBytes: 16 };

describe('runtime files', () => {
	it('fetches a runtime file once from this site and reads it from the voice cache after that', async () => {
		const { caches } = memoryCaches();
		const fetcher = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
		const first = await runtimeFile(caches, fetcher as unknown as typeof fetch, FILE);
		const second = await runtimeFile(caches, fetcher as unknown as typeof fetch, FILE);
		expect(first).toMatchObject({ transferredBytes: 3, kept: true });
		expect(second).toMatchObject({ transferredBytes: 0, kept: true });
		expect([...second.bytes]).toEqual([1, 2, 3]);
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher).toHaveBeenCalledWith(FILE.url, { cache: 'no-store', credentials: 'same-origin' });
	});

	it('refuses a file over its cap or a failed answer, and keeps nothing', async () => {
		const { caches, stores } = memoryCaches();
		const large = async () => new Response(new Uint8Array(17));
		await expect(runtimeFile(caches, large as unknown as typeof fetch, FILE)).rejects.toMatchObject({
			failure: 'too-large',
		});
		const missing = async () => new Response(null, { status: 404 });
		await expect(runtimeFile(caches, missing as unknown as typeof fetch, FILE)).rejects.toMatchObject({
			failure: 'unavailable',
		});
		expect(stores.get(VOICE_CACHE)?.size ?? 0).toBe(0);
	});

	it('still runs a file this session when the browser refuses to keep it', async () => {
		const { caches } = memoryCaches(true);
		const fetcher = async () => new Response(new Uint8Array([7]));
		expect(await runtimeFile(caches, fetcher as unknown as typeof fetch, FILE)).toMatchObject({
			transferredBytes: 1,
			kept: false,
		});
	});

	it('removes what an earlier runtime or voice left behind and keeps the current set', async () => {
		const { caches, stores } = memoryCaches();
		const cache = await caches.open(VOICE_CACHE);
		for (const url of ['/old-runtime.wasm', FILE.url, 'https://huggingface.co/voice.onnx']) {
			await cache.put(url, new Response('x'));
		}
		expect(await keepOnly(caches, [FILE.url, 'https://huggingface.co/voice.onnx'], BASE)).toBe(1);
		expect([...(stores.get(VOICE_CACHE)?.keys() ?? [])]).toEqual([
			new URL(FILE.url, BASE).href,
			'https://huggingface.co/voice.onnx',
		]);
	});

	it('creates no cache when there is nothing kept', async () => {
		const { caches, stores } = memoryCaches();
		expect(await keepOnly(caches, [FILE.url], BASE)).toBe(0);
		expect(stores.has(VOICE_CACHE)).toBe(false);
	});
});
