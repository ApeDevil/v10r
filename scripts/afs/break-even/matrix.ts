import type { WorldShape } from './fixture-world.ts';

export const NETWORK_PROFILES = {
	N0: { label: 'loopback, CPU 1×', latencyMs: 0, downloadKbps: 0, uploadKbps: 0, cpuRate: 1 },
	N1: {
		label: '150 ms RTT, 1.6 Mbit/s, CPU 4× (slow phone)',
		latencyMs: 150,
		downloadKbps: 1600,
		uploadKbps: 750,
		cpuRate: 4,
	},
	N2: {
		label: '40 ms RTT, 20 Mbit/s, CPU 1× (desktop broadband)',
		latencyMs: 40,
		downloadKbps: 20000,
		uploadKbps: 5000,
		cpuRate: 1,
	},
} as const;
export type NetworkProfile = keyof typeof NETWORK_PROFILES;

export const CACHE_CONDITIONS = ['cold', 'warm', 'partial-10', 'partial-50'] as const;
export type CacheCondition = (typeof CACHE_CONDITIONS)[number];

export type Switching = 'blocked' | 'interleaved' | 'random';
export type Locality = 'aligned' | 'scattered';

export interface Workload {
	used: number;
	locality: Locality;
	switching: Switching;
	steps: number;
	thinkMs: number;
	idleMs: number;
}

export interface BreakEvenPoint {
	id: string;
	series: string;
	world: WorldShape;
	workload: Workload;
	cache: CacheCondition;
	profile: NetworkProfile;
}

export interface PlannedStep {
	feature: number;
	input: number;
}

export const SERIES = {
	counts: 'Available/used counts 2/1, 10/2, 50/3, 100/5, 100/100',
	available: 'Available count varied, identical work (2 features used)',
	size: 'Feature size 1 KB–5 MB, 10 available, 2 used',
	utilization: 'Utilization 5–100 % of 20 features',
	switching: 'Switching frequency with suspension and re-initialization',
	sharing: 'Share of code in dependencies shared within a context',
	init: 'Initialization cost per feature',
	cache: 'Cold, warm and partially invalidated cache',
	session: 'Session length and idle work',
	locality: 'Used features clustered in one context or scattered',
	noise: 'A/A: eager against eager, for the noise floor',
} as const;
export type SeriesId = keyof typeof SERIES;

const BASE_WORLD: WorldShape = {
	available: 10,
	featureBytes: 50_000,
	sharedFraction: 0.2,
	contextSize: 5,
	commonCount: 1,
	initWork: 300_000,
	idleWork: true,
	suspendAfterSteps: 4,
	suspendAfterMs: 1000,
	changedFeatures: [],
};

export function commonCountFor(available: number): number {
	return Math.min(available, Math.max(1, Math.round(available / 10)));
}

function world(overrides: Partial<WorldShape>): WorldShape {
	const merged = { ...BASE_WORLD, ...overrides };
	return {
		...merged,
		contextSize: Math.min(merged.contextSize, merged.available),
		commonCount: overrides.commonCount ?? commonCountFor(merged.available),
	};
}

function workload(used: number, overrides: Partial<Workload> = {}): Workload {
	return {
		used,
		locality: 'aligned',
		switching: 'interleaved',
		steps: Math.max(10, used * 2 + 6),
		thinkMs: 20,
		idleMs: 1500,
		...overrides,
	};
}

export function formatBytes(bytes: number): string {
	if (bytes >= 1_000_000) return `${+(bytes / 1_000_000).toFixed(2)} MB`;
	if (bytes >= 1_000) return `${+(bytes / 1_000).toFixed(1)} KB`;
	return `${bytes} B`;
}

export function pointId(point: Omit<BreakEvenPoint, 'id'>): string {
	const w = point.world;
	const l = point.workload;
	return [
		point.series,
		`${w.available}/${l.used}`,
		formatBytes(w.featureBytes).replace(' ', ''),
		`share${Math.round(w.sharedFraction * 100)}`,
		`init${w.initWork}`,
		l.locality,
		l.switching,
		`steps${l.steps}`,
		point.cache,
		point.profile,
	].join(':');
}

function point(
	series: SeriesId,
	worldShape: WorldShape,
	work: Workload,
	cache: CacheCondition,
	profile: NetworkProfile,
): BreakEvenPoint {
	const partial = { series, world: worldShape, workload: work, cache, profile };
	return { ...partial, id: pointId(partial) };
}

export function seriesPoints(series: SeriesId): BreakEvenPoint[] {
	const points: BreakEvenPoint[] = [];
	const profiles: NetworkProfile[] = ['N0', 'N1', 'N2'];
	switch (series) {
		case 'counts':
			for (const [available, used] of [
				[2, 1],
				[10, 2],
				[50, 3],
				[100, 5],
				[100, 100],
			])
				for (const featureBytes of [10_000, 100_000])
					for (const profile of profiles)
						points.push(point(series, world({ available, featureBytes }), workload(used), 'cold', profile));
			break;
		case 'available':
			for (const available of [2, 5, 10, 25, 50, 100])
				for (const profile of ['N0', 'N1'] as const)
					points.push(point(series, world({ available }), workload(2, { steps: 10 }), 'cold', profile));
			break;
		case 'size':
			for (const featureBytes of [1_000, 10_000, 100_000, 1_000_000, 5_000_000])
				for (const profile of profiles)
					points.push(point(series, world({ featureBytes }), workload(2), 'cold', profile));
			break;
		case 'utilization':
			for (const used of [1, 2, 4, 8, 12, 16, 20])
				for (const profile of ['N0', 'N1'] as const)
					points.push(point(series, world({ available: 20 }), workload(used, { steps: 46 }), 'cold', profile));
			break;
		case 'switching':
			for (const switching of ['blocked', 'interleaved', 'random'] as const)
				for (const profile of ['N0', 'N1'] as const)
					points.push(
						point(series, world({ initWork: 3_000_000 }), workload(5, { switching, steps: 40 }), 'cold', profile),
					);
			break;
		case 'sharing':
			for (const sharedFraction of [0, 0.5, 0.9])
				for (const profile of ['N0', 'N1'] as const)
					points.push(point(series, world({ sharedFraction }), workload(3), 'cold', profile));
			break;
		case 'init':
			for (const initWork of [0, 3_000_000, 30_000_000])
				for (const profile of ['N0', 'N1'] as const)
					points.push(point(series, world({ initWork }), workload(3), 'cold', profile));
			break;
		case 'cache':
			for (const cache of ['cold', 'warm', 'partial-10', 'partial-50'] as const)
				for (const profile of ['N1', 'N2'] as const)
					points.push(point(series, world({ available: 50 }), workload(3), cache, profile));
			break;
		case 'session':
			for (const steps of [10, 60, 300])
				points.push(point(series, world({}), workload(3, { steps, thinkMs: 10, idleMs: 4000 }), 'cold', 'N0'));
			break;
		case 'locality':
			for (const locality of ['aligned', 'scattered'] as const)
				for (const profile of ['N0', 'N1'] as const)
					points.push(point(series, world({ available: 50 }), workload(5, { locality }), 'cold', profile));
			break;
		case 'noise':
			for (const profile of profiles) {
				points.push(point(series, world({}), workload(2), 'cold', profile));
				points.push(point(series, world({ available: 50 }), workload(3), 'cold', profile));
			}
			break;
	}
	return points;
}

export function usedFeatures(available: number, work: Workload): number[] {
	if (work.locality === 'aligned' || work.used >= available) return Array.from({ length: work.used }, (_, i) => i);
	const stride = available / work.used;
	return Array.from({ length: work.used }, (_, i) => Math.floor(i * stride));
}

export function planSteps(available: number, work: Workload, seed: number): PlannedStep[] {
	const used = usedFeatures(available, work);
	const steps: PlannedStep[] = [];
	let state = seed >>> 0 || 1;
	const random = () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
	const perFeature = Math.ceil(work.steps / used.length);
	for (let index = 0; index < Math.max(work.steps, used.length); index++) {
		let feature: number;
		if (work.switching === 'blocked') feature = used[Math.min(used.length - 1, Math.floor(index / perFeature))];
		else if (index < used.length) feature = used[index];
		else if (work.switching === 'interleaved') feature = used[index % used.length];
		else feature = used[Math.floor(random() * used.length)];
		steps.push({ feature, input: index * 7919 });
	}
	return steps;
}

export function changedFeaturesFor(cache: CacheCondition, available: number): number[] {
	if (!cache.startsWith('partial-')) return [];
	const share = Number(cache.slice('partial-'.length)) / 100;
	const count = Math.max(1, Math.round(available * share));
	const stride = available / count;
	return Array.from({ length: count }, (_, i) => Math.floor(i * stride + stride / 2));
}
