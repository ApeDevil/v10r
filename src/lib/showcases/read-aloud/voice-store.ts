import type { StoredArtifact, VoiceStore } from './provisioning.ts';

export const VOICE_CACHE = 'v10r-provisioned-voice-v1';
const DIGEST_HEADER = 'x-v10r-sha256';

export function cacheVoiceStore(caches: CacheStorage): VoiceStore {
	return {
		async read(url) {
			const cache = await caches.open(VOICE_CACHE);
			const response = await cache.match(url);
			const sha256 = response?.headers.get(DIGEST_HEADER);
			if (!response || !sha256) return null;
			return { bytes: new Uint8Array(await response.arrayBuffer()), sha256 };
		},
		async write(url, artifact: StoredArtifact) {
			const cache = await caches.open(VOICE_CACHE);
			await cache.put(
				url,
				new Response(artifact.bytes as Uint8Array<ArrayBuffer>, {
					headers: { 'content-type': 'application/octet-stream', [DIGEST_HEADER]: artifact.sha256 },
				}),
			);
		},
		clear() {
			return caches.delete(VOICE_CACHE);
		},
	};
}

export async function hasStoredVoice(caches: CacheStorage, urls: readonly string[]): Promise<boolean> {
	if (!(await caches.has(VOICE_CACHE))) return false;
	const cache = await caches.open(VOICE_CACHE);
	const found = await Promise.all(urls.map((url) => cache.match(url)));
	return found.every(Boolean);
}
