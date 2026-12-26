import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Rhythm = 'idle' | 'interaction' | 'sustained';

export interface EnergyWorkload {
	rhythm: Rhythm;
	path: string;
	seconds: number;
	storage?: Record<string, string>;
	/** Selectors clicked in turn, one every `everyMs`, from the start of the window. */
	clicks?: { selectors: readonly string[]; everyMs: number };
	/** Fewer animation frames a second than this means the motion was not sustained. */
	leastFrameRate?: number;
}

const PRODUCT_BROWSER = '/showcases/3d/product-browser/heat-pump';
const drawnAs = (render: 'svg' | '3d', motion: 'on' | 'off') => ({
	'product-browser-render': render,
	'product-browser-motion': motion,
});

export const WORKLOADS: Record<string, EnergyWorkload> = {
	'idle-document': { rhythm: 'idle', path: '/cost-efficiency', seconds: 20 },
	'idle-scene': { rhythm: 'idle', path: PRODUCT_BROWSER, seconds: 20, storage: drawnAs('svg', 'off') },
	'interaction-unfold': {
		rhythm: 'interaction',
		path: PRODUCT_BROWSER,
		seconds: 24,
		storage: drawnAs('svg', 'off'),
		clicks: {
			selectors: ['a[data-class="heat-pump/air-to-water"]', 'a[data-trail="heat-pump/air-to-water"]'],
			everyMs: 3000,
		},
	},
	'sustained-ambient-svg': {
		rhythm: 'sustained',
		path: PRODUCT_BROWSER,
		seconds: 30,
		storage: drawnAs('svg', 'on'),
		leastFrameRate: 5,
	},
	'sustained-scene-webgl': {
		rhythm: 'sustained',
		path: '/showcases/3d/animated-scene',
		seconds: 30,
		leastFrameRate: 10,
	},
};

export const clicksIn = ({ seconds, clicks }: EnergyWorkload) =>
	clicks ? Math.floor((seconds * 1000) / clicks.everyMs) : 0;

export interface WindowSpread {
	median: number;
	min: number;
	max: number;
	/** Standard deviation as a share of the mean, in percent. */
	variation: number;
}

export function spreadOf(values: readonly number[]): WindowSpread {
	if (values.length === 0) throw new Error('no windows to summarize');
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length >> 1;
	const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
	const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
	const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, values.length - 1);
	return {
		median,
		min: sorted[0],
		max: sorted[sorted.length - 1],
		variation: mean === 0 ? 0 : (100 * Math.sqrt(variance)) / mean,
	};
}

/** With fewer windows a side than this, separate ranges happen by chance in more than 1 of 100 comparisons. */
export const LEAST_WINDOWS = 5;

export type WorkVerdict = 'less' | 'more' | 'no clear difference' | 'too few windows';

export function verdictOf(tested: readonly number[], against: readonly number[]): WorkVerdict {
	if (Math.min(tested.length, against.length) < LEAST_WINDOWS) return 'too few windows';
	if (Math.max(...tested) < Math.min(...against)) return 'less';
	if (Math.min(...tested) > Math.max(...against)) return 'more';
	return 'no clear difference';
}

export interface EnergyCounter {
	name: string;
	microjoules: number;
	wrapsAt: number;
}

const textAt = (path: string) => readFileSync(path, 'utf8').trim();

/** The processor packages' own energy counters, or none where the machine has none or does not let us read them. */
export function readPackageEnergy(root = '/sys/class/powercap'): EnergyCounter[] {
	if (!existsSync(root)) return [];
	return readdirSync(root)
		.filter((entry) => /^intel-rapl:\d+$/.test(entry))
		.sort()
		.flatMap((entry) => {
			try {
				return [
					{
						name: textAt(join(root, entry, 'name')),
						microjoules: Number(textAt(join(root, entry, 'energy_uj'))),
						wrapsAt: Number(textAt(join(root, entry, 'max_energy_range_uj'))),
					},
				];
			} catch {
				return [];
			}
		});
}

export function joulesBetween(before: readonly EnergyCounter[], after: readonly EnergyCounter[]): number | null {
	if (before.length === 0 || before.length !== after.length) return null;
	return before.reduce((sum, from, at) => {
		const used = after[at].microjoules - from.microjoules;
		return sum + (used < 0 ? used + from.wrapsAt : used) / 1e6;
	}, 0);
}

export function hottestCelsius(root = '/sys/class/thermal'): number | null {
	if (!existsSync(root)) return null;
	const readings = readdirSync(root)
		.filter((entry) => entry.startsWith('thermal_zone'))
		.flatMap((entry) => {
			try {
				return [Number(textAt(join(root, entry, 'temp'))) / 1000];
			} catch {
				return [];
			}
		});
	return readings.length ? Math.max(...readings) : null;
}
