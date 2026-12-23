import { describe, expect, it } from 'vitest';
import { changedFeaturesFor, planSteps, SERIES, type SeriesId, seriesPoints, usedFeatures } from './matrix.ts';

const work = { used: 4, locality: 'aligned', switching: 'interleaved', steps: 20, thinkMs: 0, idleMs: 0 } as const;

describe('planSteps', () => {
	it('uses exactly the used features under every switching pattern', () => {
		for (const switching of ['blocked', 'interleaved', 'random'] as const) {
			const steps = planSteps(10, { ...work, switching }, 7);
			expect(new Set(steps.map((step) => step.feature))).toEqual(new Set([0, 1, 2, 3]));
			expect(steps).toHaveLength(20);
		}
	});

	it('switches least when blocked and most when interleaved', () => {
		const switches = (switching: 'blocked' | 'interleaved') =>
			planSteps(10, { ...work, switching }, 7).filter((step, i, all) => i > 0 && all[i - 1].feature !== step.feature)
				.length;
		expect(switches('blocked')).toBe(3);
		expect(switches('interleaved')).toBe(19);
	});

	it('is deterministic for a seed', () => {
		expect(planSteps(10, { ...work, switching: 'random' }, 3)).toEqual(
			planSteps(10, { ...work, switching: 'random' }, 3),
		);
	});
});

describe('workload shapes', () => {
	it('spreads scattered features across contexts', () => {
		expect(usedFeatures(50, { ...work, used: 5, locality: 'scattered' })).toEqual([0, 10, 20, 30, 40]);
	});

	it('changes the stated share of features for a partial cache', () => {
		expect(changedFeaturesFor('partial-10', 50)).toHaveLength(5);
		expect(changedFeaturesFor('cold', 50)).toEqual([]);
	});

	it('covers every count pair the goal names', () => {
		const pairs = new Set(seriesPoints('counts').map((p) => `${p.world.available}/${p.workload.used}`));
		expect(pairs).toEqual(new Set(['2/1', '10/2', '50/3', '100/5', '100/100']));
	});

	it('gives every point a unique id', () => {
		const ids = (Object.keys(SERIES) as SeriesId[]).flatMap((s) => seriesPoints(s).map((p) => p.id));
		expect(new Set(ids).size).toBe(ids.length);
	});
});
