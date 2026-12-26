import * as m from '#lib/paraglide/messages.js';
import { getFieldVitals, getOriginHealth, scoreSnapshot, snapshot } from '#lib/server/perf/index.ts';
import type { PageServerLoad } from './$types';
import { SAMPLE_ORIGINS, SAMPLE_VITALS } from './sample-telemetry';

/**
 * Public, and safe to be: every number here is an aggregate about the SITE, not
 * about a visitor. No identifiers, no per-session rows, no free text. The one
 * borderline field is `worstTarget`, which is a CSS selector for an element in
 * the public DOM — it describes the page, not the person who loaded it.
 */
export const load: PageServerLoad = async () => {
	const days = 30;

	const [vitals, origins] = await Promise.all([
		getFieldVitals(days).catch(() => []),
		getOriginHealth(days).catch(() => ({ census: [], total: 0, prodShare: 0, devSamples: 0 })),
	]);

	const sample = vitals.length === 0 || origins.total === 0;

	return {
		sampleNotice: sample ? m.showcase_obs_overview_field_sample() : null,
		vitals: sample ? SAMPLE_VITALS : vitals,
		origins: sample ? SAMPLE_ORIGINS : origins,
		lab: {
			generatedAt: snapshot.generatedAt,
			nodeEnv: snapshot.nodeEnv,
			metrics: snapshot.metrics,
			scored: scoreSnapshot(),
		},
	};
};
