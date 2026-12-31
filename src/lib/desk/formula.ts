/**
 * What a desk sheet's formulas mean. It sits below the component layer because a sheet has two
 * writers, the grid and the AI tools, and a value one of them stores must be the value the other
 * would compute. So it knows no language: `cell-notation.ts` turns what a person types into the
 * one stored form read here.
 */
import { dayOf, isDay, readNumber } from './cell-literal.ts';
import { type Formula, LOST_CELL, parseFormula } from './formula-syntax.ts';

export type CellValue = string | number | null;

/** Function to retrieve a cell's evaluated value by col/row (0-indexed) */
export type CellGetter = (col: number, row: number) => CellValue;

/** A cell's own text by col/row (0-indexed), or undefined where the grid is empty. */
export type RawCellGetter = (col: number, row: number) => string | undefined;

/** Why a formula has no value, with the value that stands in its place. */
const FAILURES = {
	unreadable: '#ERROR',
	arguments: '#ERROR',
	circle: '#CIRC!',
	'lost-cell': LOST_CELL,
	'unknown-function': '#NAME?',
	'not-a-number': '#VALUE!',
	'divided-by-zero': '#DIV/0!',
	'no-numbers': '#DIV/0!',
	'not-found': '#N/A',
} as const;

export type FormulaFailure = keyof typeof FAILURES;
export type FormulaError = (typeof FAILURES)[FormulaFailure];

/**
 * Membership, not a leading "#": a cell holding `#1 pick` is data, and treating it as a
 * failure would both mark it red and poison every aggregate that reads it.
 */
export function isFormulaError(value: unknown): value is FormulaError {
	return Object.values<unknown>(FAILURES).includes(value);
}

export interface FormulaProblem {
	reason: FormulaFailure;
	/** The function or the cell it is about. */
	about?: string;
	/** The other cell that has the mistake. */
	origin?: string;
}

export interface FormulaResult {
	value: CellValue;
	problem?: FormulaProblem;
	/** Cells with text that a function for numbers left out. */
	uncounted: number;
}

/** The last addressable row, so a range such as `A1:Z99999999` cannot exhaust the tab or the server. */
export const MAX_SHEET_ROWS = 1000;

/** Convert 0-indexed column to letter: 0 → "A", 25 → "Z" */
export function colLabel(col: number): string {
	return String.fromCharCode(65 + col);
}

/** Convert col/row (0-indexed) to cell label: (1, 0) → "B1" */
export function cellLabel(col: number, row: number): string {
	return `${colLabel(col)}${row + 1}`;
}

/** Parse a cell reference like "B5" into {col: 1, row: 4} (0-indexed). Returns null outside A1:Z1000. */
export function parseCellRef(ref: string): { col: number; row: number } | null {
	const match = ref.match(/^([A-Z])(\d+)$/);
	if (!match) return null;
	const col = match[1].charCodeAt(0) - 65;
	const row = parseInt(match[2], 10) - 1;
	if (row < 0 || row >= MAX_SHEET_ROWS) return null;
	return { col, row };
}

/** Expand a range like "A1:C3" into an array of {col, row} addresses */
export function expandRange(from: string, to: string): { col: number; row: number }[] {
	const start = parseCellRef(from);
	const end = parseCellRef(to);
	if (!start || !end) return [];

	const cells: { col: number; row: number }[] = [];
	const minCol = Math.min(start.col, end.col);
	const maxCol = Math.max(start.col, end.col);
	const minRow = Math.min(start.row, end.row);
	const maxRow = Math.max(start.row, end.row);

	for (let r = minRow; r <= maxRow; r++) {
		for (let c = minCol; c <= maxCol; c++) {
			cells.push({ col: c, row: r });
		}
	}
	return cells;
}

/** A cell's own text as a value: a written number becomes one, everything else stays text. */
export function parseLiteral(raw: string): CellValue {
	return raw === '' ? null : (readNumber(raw) ?? raw);
}

const literalResult = (raw: string | undefined): FormulaResult => ({ value: parseLiteral(raw ?? ''), uncounted: 0 });

/**
 * Build the reader that resolves a whole grid for one recalculation pass.
 *
 * Storage order carries no dependency information, since a cell's inputs may be stored after
 * it. Every reference is resolved depth-first and memoized for the pass, and one `visiting`
 * stack spans cell boundaries, so a reference that re-enters a cell still being computed
 * reports #CIRC! rather than that cell's stale value.
 */
export function createGridEvaluator(getRaw: RawCellGetter): (col: number, row: number) => FormulaResult {
	const resolved = new Map<string, FormulaResult>();
	const visiting = new Set<string>();

	const resultAt = (col: number, row: number): FormulaResult => {
		const label = cellLabel(col, row);
		const memoized = resolved.get(label);
		if (memoized) return memoized;

		const raw = getRaw(col, row);
		if (!raw?.startsWith('=')) return literalResult(raw);
		if (visiting.has(label)) return { value: FAILURES.circle, uncounted: 0 };

		visiting.add(label);
		const result = formulaResult(raw, (c, r) => resultAt(c, r).value);
		visiting.delete(label);
		const { problem } = result;
		if (problem?.origin) problem.origin = resolved.get(problem.origin)?.problem?.origin ?? problem.origin;
		resolved.set(label, result);
		return result;
	};

	return resultAt;
}

/** The getter that resolves a whole grid for one recalculation pass, values only. */
export function createGridResolver(getRaw: RawCellGetter): CellGetter {
	const resultAt = createGridEvaluator(getRaw);
	return (col, row) => resultAt(col, row).value;
}

/** Computed value of a formula that starts with "=", or the error that stands in its place. */
export function evaluateFormula(expr: string, getCell: CellGetter): CellValue {
	return expr.startsWith('=') ? formulaResult(expr, getCell).value : expr;
}

class Failure extends Error {
	readonly problem: FormulaProblem;
	constructor(reason: FormulaFailure, about?: string, origin?: string) {
		super(reason);
		this.problem = { reason, about, origin };
	}
}

/** Mid-calculation a comparison is a truth value; in a cell it is the text TRUE or FALSE. */
type Operand = CellValue | boolean;

interface Sheet {
	getCell: CellGetter;
	uncounted: number;
}

function formulaResult(expr: string, getCell: CellGetter): FormulaResult {
	const sheet: Sheet = { getCell, uncounted: 0 };
	try {
		const formula = parseFormula(expr.slice(1));
		if (!formula) throw new Failure('unreadable');
		const value = operandOf(formula, sheet);
		if (typeof value === 'number' && !Number.isFinite(value)) throw new Failure('not-a-number');
		const shown = typeof value === 'boolean' ? textOf(value) : Object.is(value, -0) ? 0 : value;
		return { value: shown, uncounted: sheet.uncounted };
	} catch (error) {
		const problem: FormulaProblem = error instanceof Failure ? error.problem : { reason: 'unreadable' };
		return { value: FAILURES[problem.reason], problem, uncounted: 0 };
	}
}

const textOf = (value: Operand) =>
	typeof value === 'boolean'
		? String(value).toUpperCase()
		: typeof value === 'number'
			? String(exact(value))
			: (value ?? '');

const EXACT_DIGITS = 15;

/** Fractions as people count them: 0.1 + 0.2 is 0.3. */
const exact = (value: number) => (Number.isInteger(value) ? value : Number(value.toPrecision(EXACT_DIGITS)));

const addressOf = (cell: string) => {
	const ref = parseCellRef(cell.replaceAll('$', '').toUpperCase());
	if (!ref) throw new Failure('lost-cell', cell.toUpperCase());
	return ref;
};

function cellValue({ col, row }: { col: number; row: number }, sheet: Sheet): CellValue {
	const value = sheet.getCell(col, row);
	if (!isFormulaError(value)) return value;
	const reason = Object.entries(FAILURES).find(([, error]) => error === value)?.[0] as FormulaFailure;
	throw new Failure(reason, undefined, reason === 'circle' ? undefined : cellLabel(col, row));
}

function operandOf(formula: Formula, sheet: Sheet): Operand {
	switch (formula.is) {
		case 'value':
			return formula.value;
		case 'cell':
			return cellValue(addressOf(formula.cell), sheet);
		case 'lost':
			throw new Failure('lost-cell');
		case 'range':
			throw new Failure('unreadable');
		case 'negative':
			return -numberOf(formula.of, sheet);
		case 'percent':
			return exact(numberOf(formula.of, sheet) / 100);
		case 'operation':
			return operationValue(formula.sign, formula.left, formula.right, sheet);
		case 'call':
			return callValue(formula.name, formula.given, sheet);
	}
}

function toNumber(value: Operand, about?: string): number {
	if (value === null) return 0;
	const number = typeof value === 'number' ? value : typeof value === 'string' ? readNumber(value) : null;
	if (number === null) throw new Failure('not-a-number', about);
	return number;
}

const namedCell = (formula: Formula) =>
	formula.is === 'cell' ? formula.cell.replaceAll('$', '').toUpperCase() : undefined;

const numberOf = (formula: Formula, sheet: Sheet) => toNumber(operandOf(formula, sheet), namedCell(formula));

const DAY_LENGTH = 86_400_000;
const dayNumber = (day: string) => Date.parse(day) / DAY_LENGTH;

function dayAt(number: number): string {
	const day = dayOf(Math.floor(number) * DAY_LENGTH);
	if (!isDay(day)) throw new Failure('not-a-number');
	return day;
}

function operationValue(sign: string, leftSide: Formula, rightSide: Formula, sheet: Sheet): Operand {
	const left = operandOf(leftSide, sheet);
	const right = operandOf(rightSide, sheet);
	if (sign === '&') return textOf(left) + textOf(right);
	if (sign in COMPARISONS) return COMPARISONS[sign](compared(left, right));
	if (sign === '-' && isDay(left) && isDay(right)) return dayNumber(left) - dayNumber(right);
	if ((sign === '+' || sign === '-') && isDay(left) && !isDay(right)) {
		const days = toNumber(right, namedCell(rightSide));
		return dayAt(dayNumber(left) + (sign === '+' ? days : -days));
	}
	if (sign === '+' && isDay(right)) return dayAt(dayNumber(right) + toNumber(left, namedCell(leftSide)));
	const a = toNumber(left, namedCell(leftSide));
	const b = toNumber(right, namedCell(rightSide));
	switch (sign) {
		case '+':
			return exact(a + b);
		case '-':
			return exact(a - b);
		case '*':
			return exact(a * b);
		case '^':
			return exact(a ** b);
		default:
			if (b === 0) throw new Failure('divided-by-zero', namedCell(rightSide));
			return exact(a / b);
	}
}

const COMPARISONS: Record<string, (order: number) => boolean> = {
	'=': (order) => order === 0,
	'<>': (order) => order !== 0,
	'>': (order) => order > 0,
	'<': (order) => order < 0,
	'>=': (order) => order >= 0,
	'<=': (order) => order <= 0,
};

/** Below, at or above zero: as numbers where both sides are, otherwise as text without regard to capitals. */
function compared(left: Operand, right: Operand): number {
	const [a, b] = [left, right].map((side) =>
		side === null ? 0 : typeof side === 'number' ? side : typeof side === 'string' ? readNumber(side) : null,
	);
	if (a !== null && b !== null) return exact(a - b);
	const [first, second] = [left, right].map((side) => textOf(side).toLowerCase());
	return first === second ? 0 : first < second ? -1 : 1;
}

const TRUTH_VALUE = /^(?:true|false)$/i;

function truth(value: Operand): boolean {
	if (typeof value === 'boolean') return value;
	if (typeof value === 'string' && TRUTH_VALUE.test(value)) return value.toUpperCase() === 'TRUE';
	return toNumber(value) !== 0;
}

type Cells = { col: number; row: number }[];

function cellsOf(formula: Formula): Cells | null {
	if (formula.is === 'cell') return [addressOf(formula.cell)];
	if (formula.is !== 'range') return null;
	const [from, to] = [addressOf(formula.from), addressOf(formula.to)];
	return expandRange(cellLabel(from.col, from.row), cellLabel(to.col, to.row));
}

/** A broken input makes the whole broken: summing around a #CIRC! would answer a sheet that has no answer. */
const valuesOf = (given: Formula[], sheet: Sheet): Operand[] =>
	given.flatMap((formula) => cellsOf(formula)?.map((cell) => cellValue(cell, sheet)) ?? [operandOf(formula, sheet)]);

function countable(values: Operand[], sheet: Sheet): number[] {
	sheet.uncounted += values.filter((value) => typeof value === 'string' && value !== '').length;
	return values.filter((value) => typeof value === 'number');
}

function atLeastOne(numbers: number[]): number[] {
	if (numbers.length === 0) throw new Failure('no-numbers');
	return numbers;
}

function middle(numbers: number[]): number {
	const sorted = numbers.toSorted((a, b) => a - b);
	const half = sorted.length / 2;
	return Number.isInteger(half) ? exact((sorted[half - 1] + sorted[half]) / 2) : sorted[Math.floor(half)];
}

/** Text and empty cells of a range say neither yes nor no, so they are left out. */
function truthsOf(name: string, given: Formula[], sheet: Sheet): boolean[] {
	const truths = given.flatMap((formula) => {
		const cells = cellsOf(formula);
		if (!cells) return [truth(operandOf(formula, sheet))];
		return cells
			.map((cell) => cellValue(cell, sheet))
			.filter((value) => typeof value === 'number' || (typeof value === 'string' && TRUTH_VALUE.test(value)))
			.map(truth);
	});
	if (truths.length === 0) throw new Failure('arguments', name);
	return truths;
}

/** Without `isSorted` only an equal value counts, with it the last one that is not larger. */
function rowOf(wanted: Operand, keys: Operand[], isSorted: boolean): number {
	const order = (key: Operand) => (key === null || typeof key !== typeof wanted ? Number.NaN : compared(key, wanted));
	return isSorted ? keys.findLastIndex((key) => order(key) <= 0) : keys.findIndex((key) => order(key) === 0);
}

const total = (numbers: number[]) => exact(numbers.reduce((sum, number) => sum + number, 0));
const lowest = (numbers: number[]) => numbers.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);

/** The criterion of COUNTIF and SUMIF: `5`, `"food"`, `">10"`, `"<>"`. */
function matcher(criterion: Operand): (value: CellValue) => boolean {
	const [, sign, operand] = textOf(criterion).match(/^(>=|<=|<>|>|<|=)?(.*)$/s) ?? [];
	const holds = COMPARISONS[sign ?? '='];
	const wanted = parseLiteral(operand);
	return (value) => {
		if (typeof wanted === typeof value) return holds(compared(value, wanted));
		if (wanted === null && value === '') return holds(0);
		return sign === '<>';
	};
}

/** Half away from zero, on the digits as they are written: 1.005 with two decimals is 1.01. */
function rounded(value: number, digits: number): number {
	const shifted = (number: number, by: number) => {
		const [mantissa, exponent = '0'] = String(number).split('e');
		return Number(`${mantissa}e${Number(exponent) + by}`);
	};
	const places = Math.trunc(digits);
	return Math.sign(value) * shifted(Math.round(shifted(Math.abs(value), places)), -places);
}

function today(): string {
	const now = new Date();
	return dayOf(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

interface SheetFunction {
	/** Fewest and most values it takes. */
	takes: readonly [number, number];
	value(given: Formula[], sheet: Sheet): Operand;
}

const FUNCTIONS = {
	SUM: {
		takes: [1, Number.POSITIVE_INFINITY],
		value: (given, sheet) => total(countable(valuesOf(given, sheet), sheet)),
	},
	AVERAGE: {
		takes: [1, Number.POSITIVE_INFINITY],
		value(given, sheet) {
			const numbers = atLeastOne(countable(valuesOf(given, sheet), sheet));
			return exact(total(numbers) / numbers.length);
		},
	},
	MEDIAN: {
		takes: [1, Number.POSITIVE_INFINITY],
		value: (given, sheet) => middle(atLeastOne(countable(valuesOf(given, sheet), sheet))),
	},
	MIN: {
		takes: [1, Number.POSITIVE_INFINITY],
		value(given, sheet) {
			const numbers = countable(valuesOf(given, sheet), sheet);
			return numbers.length > 0 ? lowest(numbers) : 0;
		},
	},
	MAX: {
		takes: [1, Number.POSITIVE_INFINITY],
		value(given, sheet) {
			const numbers = countable(valuesOf(given, sheet), sheet);
			return numbers.length > 0 ? -lowest(numbers.map((number) => -number)) : 0;
		},
	},
	COUNT: {
		takes: [1, Number.POSITIVE_INFINITY],
		value(given, sheet) {
			const values = valuesOf(given, sheet);
			const days = values.filter(isDay).length;
			return (
				days +
				countable(
					values.filter((value) => !isDay(value)),
					sheet,
				).length
			);
		},
	},
	COUNTA: {
		takes: [1, Number.POSITIVE_INFINITY],
		value: (given, sheet) => valuesOf(given, sheet).filter((value) => value !== null && value !== '').length,
	},
	COUNTIF: {
		takes: [2, 2],
		value([where, criterion], sheet) {
			const cells = cellsOf(where);
			if (!cells) throw new Failure('arguments', 'COUNTIF');
			const matches = matcher(operandOf(criterion, sheet));
			return cells.filter((cell) => matches(cellValue(cell, sheet))).length;
		},
	},
	SUMIF: {
		takes: [2, 3],
		value([where, criterion, summed = where], sheet) {
			const cells = cellsOf(where);
			const values = cellsOf(summed);
			if (!cells || cells.length !== values?.length) throw new Failure('arguments', 'SUMIF');
			const matches = matcher(operandOf(criterion, sheet));
			const chosen = values.filter((_, at) => matches(cellValue(cells[at], sheet)));
			return total(
				countable(
					chosen.map((cell) => cellValue(cell, sheet)),
					sheet,
				),
			);
		},
	},
	IF: {
		takes: [3, 3],
		value: ([condition, yes, no], sheet) => operandOf(truth(operandOf(condition, sheet)) ? yes : no, sheet),
	},
	AND: {
		takes: [1, Number.POSITIVE_INFINITY],
		value: (given, sheet) => truthsOf('AND', given, sheet).every(Boolean),
	},
	OR: {
		takes: [1, Number.POSITIVE_INFINITY],
		value: (given, sheet) => truthsOf('OR', given, sheet).some(Boolean),
	},
	VLOOKUP: {
		takes: [3, 4],
		value([wanted, table, column, isSorted], sheet) {
			const cells = cellsOf(table);
			const right = Math.max(...(cells ?? []).map(({ col }) => col));
			const [first] = cells ?? [];
			const chosen = Math.trunc(numberOf(column, sheet));
			if (!cells || chosen < 1 || first.col + chosen - 1 > right) throw new Failure('arguments', 'VLOOKUP');
			const value = operandOf(wanted, sheet);
			const rows = cells.filter(({ col }) => col === first.col);
			const at = rowOf(
				value,
				rows.map((cell) => cellValue(cell, sheet)),
				isSorted ? truth(operandOf(isSorted, sheet)) : true,
			);
			if (at < 0) throw new Failure('not-found', textOf(value));
			return cellValue({ col: first.col + chosen - 1, row: rows[at].row }, sheet);
		},
	},
	ROUND: {
		takes: [2, 2],
		value: ([value, digits], sheet) => rounded(numberOf(value, sheet), numberOf(digits, sheet)),
	},
	ABS: { takes: [1, 1], value: ([value], sheet) => Math.abs(numberOf(value, sheet)) },
	TODAY: { takes: [0, 0], value: today },
} satisfies Record<string, SheetFunction>;

export type SheetFunctionName = keyof typeof FUNCTIONS;

const isFunctionName = (name: string): name is SheetFunctionName => Object.hasOwn(FUNCTIONS, name);

const readsKnownFunctions = (formula: Formula): boolean => {
	if (formula.is === 'percent' || formula.is === 'negative') return readsKnownFunctions(formula.of);
	if (formula.is === 'operation') return readsKnownFunctions(formula.left) && readsKnownFunctions(formula.right);
	if (formula.is !== 'call') return formula.is !== 'lost';
	return (
		(isFunctionName(formula.name) || Object.hasOwn(OTHER_NAMES, formula.name)) &&
		formula.given.every(readsKnownFunctions)
	);
};

/** This formula, with its `=`, means something here. */
export function isKnownFormula(raw: string): boolean {
	const formula = parseFormula(raw.slice(1));
	return formula !== null && readsKnownFunctions(formula);
}

const OTHER_NAMES: Record<string, string> = { AVG: 'AVERAGE' };

function callValue(name: string, given: Formula[], sheet: Sheet): Operand {
	const known = Object.hasOwn(OTHER_NAMES, name) ? OTHER_NAMES[name] : name;
	if (!isFunctionName(known)) throw new Failure('unknown-function', name);
	const { takes, value }: SheetFunction = FUNCTIONS[known];
	if (given.length < takes[0] || given.length > takes[1]) throw new Failure('arguments', known);
	return value(given, sheet);
}
