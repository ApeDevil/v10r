import { describe, expect, it } from 'vitest';
import { MOTION_POLICY } from '#lib/glyphs/motion-schedule.ts';
import {
	MOTION_VARIANT_IDS,
	MOTION_VARIANTS,
	motionFromQuery,
	policyOf,
	queryOfMotion,
	variantOf,
} from './motion-settings.ts';

describe('motion settings', () => {
	it('make the proposed standard from variant E, so the laboratory opens on what the browser runs', () => {
		expect(policyOf(MOTION_VARIANTS.e)).toEqual(MOTION_POLICY);
		expect(policyOf(motionFromQuery(new URLSearchParams()))).toEqual(MOTION_POLICY);
	});

	it('are five variants of one architecture: nothing but settings differs', () => {
		expect(MOTION_VARIANT_IDS).toEqual(['a', 'b', 'c', 'd', 'e']);
		const [a, b, c, d] = [MOTION_VARIANTS.a, MOTION_VARIANTS.b, MOTION_VARIANTS.c, MOTION_VARIANTS.d].map(policyOf);
		expect([a.ambient, a.functional]).toEqual([false, false]);
		expect([b.ambient, b.functional, b.timing]).toEqual([true, false, 'continuous']);
		expect([c.ambient, c.functional, c.timing]).toEqual([false, true, 'continuous']);
		expect([d.ambient, d.functional, d.timing]).toEqual([true, true, 'continuous']);
		for (const id of MOTION_VARIANT_IDS) expect(variantOf({ ...MOTION_VARIANTS[id] })).toBe(id);
	});

	it('are reproduced by the shortest link that says them', () => {
		expect(queryOfMotion(MOTION_VARIANTS.e).toString()).toBe('');
		expect(queryOfMotion(MOTION_VARIANTS.c).toString()).toBe('motion=c');
		const changed = { ...MOTION_VARIANTS.c, fan: 150, reversed: true };
		expect(queryOfMotion(changed).toString()).toBe('motion=c&fan=150&reversed=1');
		expect(motionFromQuery(queryOfMotion(changed))).toEqual(changed);
		expect(variantOf(changed)).toBeUndefined();
	});

	it('ignore what a link cannot mean, and keep every number in its range', () => {
		const settings = motionFromQuery(new URLSearchParams('motion=z&timing=often&rate=900&amplitude=-4&ambient=yes'));
		expect(settings).toEqual({ ...MOTION_VARIANTS.e, rate: 60, amplitude: 0 });
	});

	it('run a flow backwards when asked, and scale a pulse', () => {
		const policy = policyOf({ ...MOTION_VARIANTS.e, reversed: true, flow: 200, pulse: 50 });
		expect(policy.pace.flow).toBe(-2);
		expect(policy.depth).toBe(0.5);
	});
});
