import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { breakCode } from './broken-site.ts';
import { seededOrder } from './seeded-order.ts';
import { tribeInCrowd } from './tribe/index.ts';

const CHECKOUT = join(import.meta.dirname, '../..');
const PEOPLE = Array.from({ length: 30 }, (_, index) => index);

describe('the order of a crowd', () => {
	it('is the same for one seed and gathering, and another one otherwise', () => {
		const orderOf = (seed: number, gathering: string) => seededOrder(seed, gathering).shuffled(PEOPLE);
		expect(orderOf(7, 'spam')).toEqual(orderOf(7, 'spam'));
		expect(orderOf(7, 'spam')).not.toEqual(orderOf(8, 'spam'));
		expect(orderOf(7, 'spam')).not.toEqual(orderOf(7, 'follows'));
		expect(orderOf(7, 'spam').toSorted((a, b) => a - b)).toEqual(PEOPLE);
	});
});

describe('the broken rules of the tribe', () => {
	const { gatherings, brokenRules } = tribeInCrowd;

	it('leave no gathering without proof that it can fail', () => {
		expect(new Set(brokenRules.map(({ gathering }) => gathering))).toEqual(new Set(gatherings.map(({ name }) => name)));
	});

	it.each(brokenRules)('still finds the code of: $rule', (broken) => {
		const source = readFileSync(join(CHECKOUT, broken.file), 'utf8');
		expect(breakCode(source, broken)).not.toBe(source);
	});
});
