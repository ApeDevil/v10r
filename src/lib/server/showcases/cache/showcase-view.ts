import { type CacheEntry, classifyCacheError } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import {
	listShowcaseEntries,
	SHOWCASE_FRESH_READ_INTERVAL_MS,
	SHOWCASE_READ_INTERVAL_MS,
	verifyConnection,
} from './queries';
import { refillShowcase } from './seed';
import { SAMPLE_ENTRIES } from './seed-entries';

export interface ShowcaseView {
	/** True when Redis did not answer and the entries are the seed. */
	sample: boolean;
	entries: CacheEntry[];
	latencyMs: number | null;
	measuredAt: string;
}

let failedAt: number | null = null;

const sampleView = (at: number): ShowcaseView => ({
	sample: true,
	entries: [...SAMPLE_ENTRIES],
	latencyMs: null,
	measuredAt: new Date(at).toISOString(),
});

/**
 * What a cache page shows: the live keys, or the seed when Redis does not answer. A
 * failure is remembered for one read interval, so an outage or a spent quota is not asked again
 * by every view.
 */
export async function showcaseView(fresh = false, now = Date.now()): Promise<ShowcaseView> {
	const interval = fresh ? SHOWCASE_FRESH_READ_INTERVAL_MS : SHOWCASE_READ_INTERVAL_MS;
	if (failedAt !== null && now - failedAt < interval) return sampleView(failedAt);
	try {
		let info = await verifyConnection(fresh);
		let entries = await listShowcaseEntries();
		if (await refillShowcase(entries, now)) {
			info = await verifyConnection();
			entries = await listShowcaseEntries();
		}
		failedAt = null;
		return { sample: false, entries, latencyMs: info.latencyMs, measuredAt: info.measuredAt };
	} catch (err) {
		failedAt = now;
		logRepeatedFailure(
			'showcase-cache:read',
			() => `[showcase-cache] sample data shown: ${describeFailure(classifyCacheError(err))}`,
		);
		return sampleView(now);
	}
}
