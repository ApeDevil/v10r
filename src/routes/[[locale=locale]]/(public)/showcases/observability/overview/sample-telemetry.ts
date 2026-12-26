import type { FieldVital, OriginHealth } from '#lib/server/perf/index.ts';

const vital = (metric: string, p75: number, warn: number, fail: number, samples: number): FieldVital => ({
	metric,
	p75,
	samples,
	devSamples: 0,
	unknownSamples: 0,
	worstTarget: null,
	verdict: p75 <= warn ? 'pass' : p75 <= fail ? 'warn' : 'fail',
	provisional: false,
	warn,
	fail,
});

export const SAMPLE_VITALS: FieldVital[] = [
	vital('LCP', 1840, 2500, 4000, 312),
	vital('INP', 128, 200, 500, 204),
	vital('CLS', 0.021, 0.1, 0.25, 312),
	vital('FCP', 1210, 1800, 3000, 318),
	vital('TTFB', 940, 800, 1800, 320),
];

export const SAMPLE_ORIGINS: OriginHealth = {
	census: [
		{ origin: 'prod', samples: 1466, sessions: 298 },
		{ origin: 'dev', samples: 61, sessions: 9 },
		{ origin: 'unknown', samples: 14, sessions: 5 },
	],
	total: 1541,
	prodShare: 95,
	devSamples: 61,
};
