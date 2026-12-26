import * as m from '#lib/paraglide/messages.js';
import { classifyCacheError } from '#lib/server/cache/errors.ts';
import { reseedCache } from '#lib/server/showcases/cache/seed.ts';
import { showcaseView } from '#lib/server/showcases/cache/showcase-view.ts';
import type { Actions, PageServerLoad } from './$types';

async function measureConnection(fresh = false) {
	const view = await showcaseView(fresh);
	return {
		title: 'Connection - Cache - Showcases',
		sample: view.sample,
		sampleNotice: view.sample ? m.showcase_db_cache_sample() : null,
		latencyMs: view.latencyMs,
		keyCount: view.entries.length,
		measuredAt: view.measuredAt,
	};
}

export const load: PageServerLoad = async () => {
	return measureConnection();
};

export const actions: Actions = {
	retest: async () => {
		return measureConnection(true);
	},

	reseed: async () => {
		try {
			const { keyCount } = await reseedCache();
			return { success: true, message: `Reseeded ${keyCount} keys.` };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return { success: false, message: cacheErr.message };
		}
	},
};

export const prerender = false;
