import { describe, expect, it } from 'vitest';
import { rangeLabel, takesReference } from './formula-pointing.ts';

describe('where a cell can go into a formula', () => {
	it.each(['=', '=A1+', '=SUM(', '=SUM(A1; ', '=A1<>', '="a"&', '=2^'])('%s takes one at its end', (formula) => {
		expect(takesReference(formula, formula.length)).toBe(true);
	});

	it.each(['', '12+', '=A1', '=SUM(A1)', '=IF(A1="a(', '=5%'])('%s takes none', (formula) => {
		expect(takesReference(formula, formula.length)).toBe(false);
	});

	it('looks at the place, not at the end', () => {
		expect(takesReference('=SUM()', 5)).toBe(true);
		expect(takesReference('=SUM()', 6)).toBe(false);
	});
});

it('names a range by its corners, whichever came first', () => {
	expect(rangeLabel({ col: 2, row: 4 }, { col: 0, row: 1 })).toBe('A2:C5');
	expect(rangeLabel({ col: 1, row: 1 }, { col: 1, row: 1 })).toBe('B2');
});
