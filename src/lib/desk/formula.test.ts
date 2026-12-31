import { describe, expect, test, vi } from 'vitest';
import {
	type CellGetter,
	type CellValue,
	cellLabel,
	colLabel,
	createGridEvaluator,
	createGridResolver,
	evaluateFormula,
	expandRange,
	isFormulaError,
	parseCellRef,
	parseLiteral,
} from './formula';

/** Build a CellGetter over a sparse map of "A1" → cell contents. */
function makeGrid(data: Record<string, CellValue>): CellGetter {
	return createGridResolver((col, row) => {
		const raw = data[cellLabel(col, row)];
		return raw === undefined || raw === null ? undefined : String(raw);
	});
}

describe('colLabel', () => {
	test('converts 0 to A', () => expect(colLabel(0)).toBe('A'));
	test('converts 25 to Z', () => expect(colLabel(25)).toBe('Z'));
});

describe('cellLabel', () => {
	test('converts (0, 0) to A1', () => expect(cellLabel(0, 0)).toBe('A1'));
	test('converts (1, 4) to B5', () => expect(cellLabel(1, 4)).toBe('B5'));
	test('converts (25, 49) to Z50', () => expect(cellLabel(25, 49)).toBe('Z50'));
});

describe('parseCellRef', () => {
	test('parses B5', () => expect(parseCellRef('B5')).toEqual({ col: 1, row: 4 }));
	test('parses A1', () => expect(parseCellRef('A1')).toEqual({ col: 0, row: 0 }));
	test('parses Z50', () => expect(parseCellRef('Z50')).toEqual({ col: 25, row: 49 }));
	test('returns null for lowercase', () => expect(parseCellRef('a1')).toBeNull());
	test('returns null for invalid', () => expect(parseCellRef('ABC')).toBeNull());
	test('returns null for empty', () => expect(parseCellRef('')).toBeNull());
	test('returns null for row 0', () => expect(parseCellRef('A0')).toBeNull());
});

describe('expandRange', () => {
	test('single cell range A1:A1', () => {
		expect(expandRange('A1', 'A1')).toEqual([{ col: 0, row: 0 }]);
	});

	test('column range A1:A3', () => {
		expect(expandRange('A1', 'A3')).toEqual([
			{ col: 0, row: 0 },
			{ col: 0, row: 1 },
			{ col: 0, row: 2 },
		]);
	});

	test('rect range A1:B2', () => {
		expect(expandRange('A1', 'B2')).toEqual([
			{ col: 0, row: 0 },
			{ col: 1, row: 0 },
			{ col: 0, row: 1 },
			{ col: 1, row: 1 },
		]);
	});

	test('reverse order B2:A1 produces same cells', () => {
		const cells = expandRange('B2', 'A1');
		expect(cells).toHaveLength(4);
		expect(cells).toContainEqual({ col: 0, row: 0 });
		expect(cells).toContainEqual({ col: 1, row: 1 });
	});

	test('returns empty for invalid refs', () => {
		expect(expandRange('ZZ', 'A1')).toEqual([]);
	});
});

describe('evaluateFormula', () => {
	const grid = makeGrid({
		A1: 10,
		A2: 20,
		A3: 30,
		A4: 'text',
		A5: null,
		B1: 5,
		B2: 15,
		B3: 25,
	});

	test('non-formula returns as-is', () => {
		expect(evaluateFormula('hello', grid)).toBe('hello');
	});

	test('empty formula returns #ERROR', () => {
		expect(evaluateFormula('=', grid)).toBe('#ERROR');
	});

	describe('SUM', () => {
		test('sums a column range', () => {
			expect(evaluateFormula('=SUM(A1:A3)', grid)).toBe(60);
		});

		test('sums across columns', () => {
			expect(evaluateFormula('=SUM(A1:B1)', grid)).toBe(15);
		});

		test('ignores non-numeric values', () => {
			expect(evaluateFormula('=SUM(A1:A5)', grid)).toBe(60);
		});

		test('empty range returns 0', () => {
			expect(evaluateFormula('=SUM(Z1:Z5)', grid)).toBe(0);
		});
	});

	describe('AVERAGE / AVG', () => {
		test('averages a range', () => {
			expect(evaluateFormula('=AVERAGE(A1:A3)', grid)).toBe(20);
		});

		test('AVG alias works', () => {
			expect(evaluateFormula('=AVG(A1:A3)', grid)).toBe(20);
		});

		test('a range without a number has no average', () => {
			expect(evaluateFormula('=AVERAGE(Z1:Z3)', grid)).toBe('#DIV/0!');
		});
	});

	describe('COUNT', () => {
		test('counts the cells with a number', () => {
			expect(evaluateFormula('=COUNT(A1:A5)', grid)).toBe(3);
			expect(evaluateFormula('=COUNTA(A1:A5)', grid)).toBe(4);
		});

		test('counts full range', () => {
			expect(evaluateFormula('=COUNT(A1:A3)', grid)).toBe(3);
		});
	});

	describe('MIN / MAX', () => {
		test('finds minimum', () => {
			expect(evaluateFormula('=MIN(A1:A3)', grid)).toBe(10);
		});

		test('finds maximum', () => {
			expect(evaluateFormula('=MAX(A1:B3)', grid)).toBe(30);
		});

		test('empty range returns 0', () => {
			expect(evaluateFormula('=MIN(Z1:Z3)', grid)).toBe(0);
		});
	});

	describe('IF', () => {
		test('true condition', () => {
			expect(evaluateFormula('=IF(A1>5, "yes", "no")', grid)).toBe('yes');
		});

		test('false condition', () => {
			expect(evaluateFormula('=IF(A1>50, "big", "small")', grid)).toBe('small');
		});

		test('equality', () => {
			expect(evaluateFormula('=IF(A1=10, "exact", "nope")', grid)).toBe('exact');
		});

		test('not equal', () => {
			expect(evaluateFormula('=IF(A1<>10, "diff", "same")', grid)).toBe('same');
		});

		test('returns cell reference value', () => {
			expect(evaluateFormula('=IF(A1>5, B1, B2)', grid)).toBe(5);
		});

		test('less than or equal', () => {
			expect(evaluateFormula('=IF(A1<=10, "ok", "no")', grid)).toBe('ok');
		});

		test('greater than or equal', () => {
			expect(evaluateFormula('=IF(A1>=11, "yes", "no")', grid)).toBe('no');
		});
	});

	describe('cell references', () => {
		test('resolves single cell ref', () => {
			expect(evaluateFormula('=A1', grid)).toBe(10);
		});

		test('lowercase ref resolves (case-insensitive)', () => {
			expect(evaluateFormula('=a1', grid)).toBe(10);
		});
	});

	describe('error propagation', () => {
		test('an unresolvable input breaks the aggregate that reads it', () => {
			const broken = makeGrid({ A1: '=A1', A2: 5 });
			expect(evaluateFormula('=SUM(A1:A2)', broken)).toBe('#CIRC!');
		});

		test('an unresolvable operand breaks the condition rather than picking a branch', () => {
			const broken = makeGrid({ A1: '=A1' });
			expect(evaluateFormula('=IF(A1>1, "yes", "no")', broken)).toBe('#CIRC!');
		});
	});

	describe('numbers and strings', () => {
		test('evaluates plain number', () => {
			expect(evaluateFormula('=42', grid)).toBe(42);
		});

		test('evaluates quoted string', () => {
			expect(evaluateFormula('="hello"', grid)).toBe('hello');
		});
	});
});

describe('parseLiteral', () => {
	test('numeric text becomes a number', () => expect(parseLiteral('42')).toBe(42));
	test('negative and decimal text becomes a number', () => expect(parseLiteral('-1.5')).toBe(-1.5));
	test('non-numeric text stays text', () => expect(parseLiteral('12 apples')).toBe('12 apples'));
	test('empty text is an empty cell', () => expect(parseLiteral('')).toBeNull());
});

describe('isFormulaError', () => {
	test('recognises the sentinels', () => {
		expect(isFormulaError('#ERROR')).toBe(true);
		expect(isFormulaError('#CIRC!')).toBe(true);
	});

	test('text that merely starts with a hash is data', () => {
		expect(isFormulaError('#1 pick')).toBe(false);
		expect(isFormulaError('#')).toBe(false);
	});

	test('values are not errors', () => {
		expect(isFormulaError(0)).toBe(false);
		expect(isFormulaError(null)).toBe(false);
	});
});

describe('createGridResolver', () => {
	test('resolves a chain regardless of the order cells are read', () => {
		const grid = makeGrid({ A1: '=B1', B1: '=C1', C1: 1 });
		expect([grid(0, 0), grid(1, 0), grid(2, 0)]).toEqual([1, 1, 1]);
	});

	test('resolves the same chain read from its far end first', () => {
		const grid = makeGrid({ A1: '=B1', B1: '=C1', C1: 1 });
		expect([grid(2, 0), grid(1, 0), grid(0, 0)]).toEqual([1, 1, 1]);
	});

	test('reports a self-reference', () => {
		expect(makeGrid({ A1: '=A1' })(0, 0)).toBe('#CIRC!');
	});

	test('reports both cells of an indirect cycle', () => {
		const grid = makeGrid({ A1: '=B1', B1: '=A1' });
		expect([grid(0, 0), grid(1, 0)]).toEqual(['#CIRC!', '#CIRC!']);
	});

	test('reports a cycle that closes through a range', () => {
		const grid = makeGrid({ A1: '=SUM(B1:B2)', B1: '=A1', B2: 5 });
		expect([grid(0, 0), grid(1, 0)]).toEqual(['#CIRC!', '#CIRC!']);
	});

	test('a shared dependency is evaluated once per pass', () => {
		const reads: string[] = [];
		const resolve = createGridResolver((col, row) => {
			const label = cellLabel(col, row);
			reads.push(label);
			return { A1: '=SUM(C1,C1)', B1: '=C1', C1: '=1' }[label];
		});
		expect([resolve(0, 0), resolve(1, 0)]).toEqual([2, 1]);
		expect(reads.filter((label) => label === 'C1')).toHaveLength(1);
	});

	test('an empty cell resolves to null, not zero', () => {
		expect(makeGrid({})(0, 0)).toBeNull();
	});
});

describe('a formula the grammar does not cover is an error, never a wrong number', () => {
	const grid = makeGrid({ A1: 1, A2: 2, A12: 40, B1: '0', C1: 'x' });

	test.each([
		['=SUM(A1:A12', '#ERROR'],
		['=IF(A1>0,1)', '#ERROR'],
		['=ROUND(1.5)', '#ERROR'],
		['=A1+', '#ERROR'],
		['=A1 A2', '#ERROR'],
		['=A1:A2', '#ERROR'],
		['=(A1', '#ERROR'],
		['=A1*1,5', '#ERROR'],
		['=A1?', '#ERROR'],
		['=SUM(A0:A2)', '#REF!'],
		['=AA1', '#REF!'],
		['=#REF!+1', '#REF!'],
		['=SUM(#REF!:#REF!)', '#REF!'],
		['=SUMME(A1)', '#NAME?'],
		['=A1+C1', '#VALUE!'],
		['=A1/B1', '#DIV/0!'],
		['=A1/D9', '#DIV/0!'],
		['=constructor(1)', '#NAME?'],
	])('%s is %s', (formula, error) => expect(evaluateFormula(formula, grid)).toBe(error));

	test('a comma or bracket inside quotes stays part of the text', () => {
		expect(evaluateFormula('=IF(A1>0,"yes, (really","no")', grid)).toBe('yes, (really');
	});

	test('IF tells a zero from an empty cell', () => {
		expect(evaluateFormula('=IF(B1="","empty","filled")', grid)).toBe('filled');
		expect(evaluateFormula('=IF(D9="","empty","filled")', grid)).toBe('empty');
	});
});

describe('sheet bounds', () => {
	test('row 1000 is the last addressable row', () => {
		expect(parseCellRef('Z1000')).toEqual({ col: 25, row: 999 });
		expect(parseCellRef('A1001')).toBeNull();
	});

	test('a range past the last row is refused instead of expanded', () => {
		expect(evaluateFormula('=SUM(A1:Z9999999)', makeGrid({ A1: 1 }))).toBe('#REF!');
	});

	test('text that JavaScript reads as a non-finite number stays text, so JSON keeps it', () => {
		expect(parseLiteral('Infinity')).toBe('Infinity');
		expect(parseLiteral('1e999')).toBe('1e999');
	});
});

describe('arithmetic', () => {
	const grid = makeGrid({
		A1: 10,
		A2: 20,
		A3: '50%',
		A4: '1.50',
		A5: '1,50',
		B1: '2026-12-29',
		B2: '2026-12-01',
		C1: 'x',
	});

	test.each<[string, CellValue]>([
		['=A1+A2', 30],
		['=A1+A2*2', 50],
		['=(A1+A2)*2', 60],
		['=A1-A2-5', -15],
		['=100/A1/2', 5],
		['=-A1+3', -7],
		['=A2*A3', 10],
		['=A2*19%', 3.8],
		['=0.1+0.2', 0.3],
		['=1-0.9', 0.1],
		['=SUM(A1:A2)+SUM(A1:A2)', 60],
		['=SUM(A1;A2)', 30],
		['=SUM(A4:A5)', 3],
		['=A1+D9', 10],
		['=9007199254740991+0', 9007199254740991],
		['="Total: "&A1+A2', 'Total: 30'],
		['="say ""hi"""', 'say "hi"'],
		['=A1>5', 'TRUE'],
		['=IF(A1+A2=30,A1*2,0)', 20],
		['=IF(C1="X","same","other")', 'same'],
		['=B1-B2', 28],
		['=B1+3', '2027-01-01'],
		['=IF(B1>B2,"later","earlier")', 'later'],
		['=ROUND(1.234,1)', 1.2],
		['=ROUND(1.005,2)', 1.01],
		['=ROUND(-2.5,0)', -3],
		['=ROUND(1234,-2)', 1200],
		['=ROUND(-0.4,0)', 0],
		['=ABS(A1-A2)', 10],
	])('%s', (formula, value) => expect(evaluateFormula(formula, grid)).toBe(value));

	test('TODAY is a day that can be calculated with', () => {
		vi.useFakeTimers({ now: new Date(2026, 11, 29, 23, 30) });
		expect(evaluateFormula('=TODAY()', grid)).toBe('2026-12-29');
		expect(evaluateFormula('=TODAY()-B2', grid)).toBe(28);
		vi.useRealTimers();
	});
});

describe('amounts and days', () => {
	const grid = makeGrid({ A1: '12.50 €', A2: '$20', A3: '-€ 3', B1: '2026-12-29', B2: 4, B3: 'x' });

	test.each<[string, CellValue]>([
		['=SUM(A1:A3)', 29.5],
		['=A1+A2', 32.5],
		['=COUNT(B1:B3)', 2],
		['=IF(A1>12,"more","less")', 'more'],
	])('%s', (formula, value) => expect(evaluateFormula(formula, grid)).toBe(value));
});

describe('powers and truth values', () => {
	const grid = makeGrid({ A1: 3, A2: 0, A3: 'x', A4: '=A1>1' });

	test.each<[string, CellValue]>([
		['=2^10', 1024],
		['=2*3^2', 18],
		['=-2^2', 4],
		['=2^-1', 0.5],
		['=2^3^2', 64],
		['=(0-8)^0.5', '#VALUE!'],
		['=AND(A1>1,A2=0)', 'TRUE'],
		['=AND(A1:A3)', 'FALSE'],
		['=OR(A1:A3)', 'TRUE'],
		['=OR(A2,A4)', 'TRUE'],
		['=AND(A3)', '#ERROR'],
		['=IF(OR(A2,FALSE),1,2)', 2],
		['=MEDIAN(5,1,3)', 3],
		['=MEDIAN(A1:A2)', 1.5],
		['=MEDIAN(A3)', '#DIV/0!'],
	])('%s', (formula, value) => expect(evaluateFormula(formula, grid)).toBe(value));
});

describe('VLOOKUP', () => {
	const grid = makeGrid({
		A1: 'Rent',
		A2: 'food',
		B1: 900,
		B2: '250 €',
		D1: 0,
		D2: 100,
		D3: 500,
		E1: 'S',
		E2: 'M',
		E3: 'L',
	});

	test.each<[string, CellValue]>([
		['=VLOOKUP("Food",A1:B2,2,FALSE)', 250],
		['=VLOOKUP("gas",A1:B2,2,FALSE)', '#N/A'],
		['=VLOOKUP(120,D1:E3,2)', 'M'],
		['=VLOOKUP(500,D1:E3,2,TRUE)', 'L'],
		['=VLOOKUP(-1,D1:E3,2)', '#N/A'],
		['=VLOOKUP(120,D1:E3,2,0)', '#N/A'],
		['=VLOOKUP(120,D1:E3,3)', '#ERROR'],
		['=VLOOKUP(120,5,1)', '#ERROR'],
	])('%s', (formula, value) => expect(evaluateFormula(formula, grid)).toBe(value));
});

describe('COUNTIF and SUMIF', () => {
	const grid = makeGrid({ A1: 'Food', A2: 'rent', A3: 'food', B1: 10, B2: 500, B3: '20,50', B5: 'x' });

	test.each<[string, CellValue]>([
		['=COUNTIF(A1:A4,"food")', 2],
		['=COUNTIF(A1:A4,"<>food")', 2],
		['=COUNTIF(A1:A4,"")', 1],
		['=COUNTIF(B1:B5,">15")', 2],
		['=COUNTIF(B1:B5,10)', 1],
		['=COUNTIF(B1:B5,"<>10")', 4],
		['=SUMIF(A1:A3,"food",B1:B3)', 30.5],
		['=SUMIF(A1:A3,A2,B1:B3)', 500],
		['=SUMIF(B1:B5,">15")', 520.5],
		['=SUMIF(A1:A3,"food",B1:B2)', '#ERROR'],
		['=COUNTIF(5,5)', '#ERROR'],
	])('%s', (formula, value) => expect(evaluateFormula(formula, grid)).toBe(value));
});

describe('what a result does not say by itself', () => {
	const resultOf = (data: Record<string, CellValue>, col = 0, row = 0) =>
		createGridEvaluator((c, r) => data[cellLabel(c, r)]?.toString())(col, row);

	test('text that a sum left out is counted, an empty cell is not', () => {
		expect(resultOf({ A1: '=SUM(B1:B4)', B1: 1, B2: 'one', B3: '007' })).toMatchObject({ value: 1, uncounted: 2 });
		expect(resultOf({ A1: '=COUNT(B1:B4)', B2: 'one' })).toMatchObject({ value: 0, uncounted: 1 });
		expect(resultOf({ A1: '=COUNTA(B1:B4)', B2: 'one' })).toMatchObject({ value: 1, uncounted: 0 });
	});

	test('a problem names the cell or the function it is about', () => {
		expect(resultOf({ A1: '=B1*2', B1: 'x' }).problem).toMatchObject({ reason: 'not-a-number', about: 'B1' });
		expect(resultOf({ A1: '=summe(B1)' }).problem).toMatchObject({ reason: 'unknown-function', about: 'SUMME' });
		expect(resultOf({ A1: '=ROUND(1)' }).problem).toMatchObject({ reason: 'arguments', about: 'ROUND' });
	});

	test('a problem that comes from another cell names the one with the mistake', () => {
		const data = { A1: '=B1+1', B1: '=C1', C1: '=1/0' };
		expect(resultOf(data).problem).toMatchObject({ reason: 'divided-by-zero', origin: 'C1' });
	});
});
