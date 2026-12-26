import * as m from '#lib/paraglide/messages.js';
import { getFunnelSteps } from '#lib/server/db/analytics/aggregations.ts';
import { readUrlState } from '#lib/state/url-state.ts';
import { rangeParams } from '../range-params';
import type { PageServerLoad } from './$types';

const FUNNEL_STEPS = [
	{ label: 'Home', path: '/' },
	{ label: 'Showcases', path: '/showcases' },
	{ label: 'Pattern Library', path: '/docs/pattern-library' },
	{ label: 'Connect', path: '/showcases/mcp' },
];

const SAMPLE_COUNTS = [420, 231, 96, 31];

const SAMPLE_FUNNEL = FUNNEL_STEPS.map((step, index) => ({
	...step,
	count: SAMPLE_COUNTS[index],
	rate: Math.round((SAMPLE_COUNTS[index] / SAMPLE_COUNTS[0]) * 100),
}));

export const load: PageServerLoad = async ({ url }) => {
	const days = Number(readUrlState(url.searchParams, rangeParams('90')).range);
	const start = performance.now();

	try {
		const funnel = await getFunnelSteps(days, FUNNEL_STEPS);
		const queryMs = Math.round((performance.now() - start) * 100) / 100;

		if (!funnel[0]?.count) return { funnel: SAMPLE_FUNNEL, sampleNotice: m.showcase_analytics_funnels_sample() };
		return { funnel, queryMs, sampleNotice: null };
	} catch {
		return { funnel: SAMPLE_FUNNEL, sampleNotice: m.showcase_analytics_funnels_sample() };
	}
};

export const prerender = false;
