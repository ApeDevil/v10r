import { describe, expect, it } from 'vitest';
import { copiedFormula, formulaAfterLines } from './formula-references.ts';

describe('a copied formula', () => {
	it.each([
		['=A1+$A1+A$1+$A$1', '=B3+$A3+B$1+$A$1'],
		['=SUM( a1:A3 , 2 )', '=SUM( B3:B5 , 2 )'],
		['="A1"&A1', '="A1"&B3'],
		['=Z1', '=#REF!'],
	])('%s', (formula, copied) => expect(copiedFormula(formula, 1, 2)).toBe(copied));

	it('reads nothing above the first row', () => expect(copiedFormula('=A1', 0, -1)).toBe('=#REF!'));
});

describe('a formula after its sheet changed', () => {
	const rows = (kind: 'insert' | 'delete', at: number, count = 1) => ({ kind, axis: 'row', at, count }) as const;

	it.each([
		['=A1+A3', rows('insert', 1), '=A1+A4'],
		['=SUM(A1:A5)', rows('insert', 2, 2), '=SUM(A1:A7)'],
		['=SUM(A1:A5)', rows('delete', 1, 2), '=SUM(A1:A3)'],
		['=SUM(A1:A5)', rows('delete', 0, 2), '=SUM(A1:A3)'],
		['=SUM(A1:A5)', rows('delete', 3, 9), '=SUM(A1:A3)'],
		['=SUM(A5:A1)', rows('delete', 3, 9), '=SUM(A3:A1)'],
		['=SUM(A2:B2)', rows('delete', 1), '=SUM(#REF!:#REF!)'],
		['=SUM(A1:A1000)', rows('insert', 1), '=SUM(A1:A1000)'],
		['=A2*2', rows('delete', 1), '=#REF!*2'],
		['=$A$3', rows('delete', 0), '=$A$2'],
		['=SUM(A1:C1)', { kind: 'delete', axis: 'column', at: 1, count: 1 } as const, '=SUM(A1:B1)'],
		['=C1', { kind: 'insert', axis: 'column', at: 0, count: 1 } as const, '=D1'],
	])('%s', (formula, change, after) => expect(formulaAfterLines(formula, change)).toBe(after));
});
