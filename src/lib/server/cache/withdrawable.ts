import { type CacheRead, readThrough } from './swr';
import type { CacheKeyParts, CachePolicy } from './tiered';

/**
 * Read content that must stop being served the moment its source withdraws it.
 *
 * `currentRevision` asks the source of truth, never a cache or a lagging replica, on every read. It
 * answers `null` once the content is withdrawn, and a revision that is never used again after that.
 */
export async function readWithdrawable<T>(
	policy: CachePolicy,
	parts: CacheKeyParts,
	currentRevision: () => Promise<string | null>,
	compute: (signal: AbortSignal) => Promise<T>,
	signal?: AbortSignal,
): Promise<CacheRead<T> | null> {
	const revision = await currentRevision();
	if (revision === null) return null;
	const id = `${parts.id}@${encodeURIComponent(revision)}`;
	return readThrough(policy, { ...parts, id }, compute, signal);
}
