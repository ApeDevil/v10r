import { ProvisioningError, readCapped } from './provisioning.ts';
import { VOICE_CACHE } from './voice-store.ts';

export interface LanguageData {
	url: string;
	bytes: number;
}

export interface RuntimeFile {
	name: string;
	url: string;
	maxBytes: number;
}

export interface RuntimeRead {
	name: string;
	bytes: Uint8Array;
	transferredBytes: number;
	kept: boolean;
}

async function answered(fetcher: typeof fetch, file: RuntimeFile, method: 'GET' | 'HEAD'): Promise<Response> {
	let response: Response;
	try {
		response = await fetcher(file.url, { method, cache: 'no-store', credentials: 'same-origin' });
	} catch (error) {
		throw new ProvisioningError('runtime-blocked', String(error));
	}
	if (response.status === 404 || response.status === 410) throw new ProvisioningError('runtime-removed', file.name);
	if (!response.ok) throw new ProvisioningError('runtime-blocked', `HTTP ${response.status}`);
	return response;
}

export async function runtimeFileAvailable(
	caches: CacheStorage,
	fetcher: typeof fetch,
	file: RuntimeFile,
): Promise<void> {
	if ((await caches.has(VOICE_CACHE)) && (await (await caches.open(VOICE_CACHE)).match(file.url))) return;
	await answered(fetcher, file, 'HEAD');
}

export async function runtimeFile(
	caches: CacheStorage,
	fetcher: typeof fetch,
	file: RuntimeFile,
): Promise<RuntimeRead> {
	const cache = await caches.open(VOICE_CACHE);
	const stored = await cache.match(file.url);
	if (stored) {
		return { name: file.name, bytes: new Uint8Array(await stored.arrayBuffer()), transferredBytes: 0, kept: true };
	}
	const response = await answered(fetcher, file, 'GET');
	const bytes = await readCapped(response, file.maxBytes).catch((error: unknown) => {
		throw error instanceof ProvisioningError ? error : new ProvisioningError('runtime-blocked', String(error));
	});
	const kept = await cache
		.put(
			file.url,
			new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { 'content-type': 'application/octet-stream' } }),
		)
		.then(
			() => true,
			() => false,
		);
	return { name: file.name, bytes, transferredBytes: bytes.byteLength, kept };
}

export async function keepOnly(caches: CacheStorage, urls: readonly string[], base: string): Promise<number> {
	if (!(await caches.has(VOICE_CACHE))) return 0;
	const cache = await caches.open(VOICE_CACHE);
	const wanted = new Set(urls.map((url) => new URL(url, base).href));
	let removed = 0;
	for (const request of await cache.keys()) {
		if (wanted.has(request.url)) continue;
		if (await cache.delete(request)) removed++;
	}
	return removed;
}
