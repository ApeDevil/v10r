import { type CellGetter, cellLabel, parseCellRef } from './formula.ts';
import { formulaAfterLines } from './formula-references.ts';
import type { LineChange } from './grid-document.ts';

export const CHART_KINDS = ['bars', 'line'] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

/** A drawing of some cells: the first column names what the first column with numbers after it measures. */
export interface SheetChart {
	kind: ChartKind;
	/** Such as `A1:B6`. */
	range: string;
}

export interface CellArea {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

export interface ChartPoint {
	name: string;
	value: number;
}

export interface ChartSeries {
	title: string;
	points: readonly ChartPoint[];
}

export const MOST_CHART_POINTS = 60;

export const areaLabel = ({ left, right, top, bottom }: CellArea) =>
	`${cellLabel(left, top)}:${cellLabel(right, bottom)}`;

export function areaOf(range: string): CellArea | null {
	const [from, to] = range.split(':').map(parseCellRef);
	return from && to
		? {
				left: Math.min(from.col, to.col),
				right: Math.max(from.col, to.col),
				top: Math.min(from.row, to.row),
				bottom: Math.max(from.row, to.row),
			}
		: null;
}

export function chartAfterLines(chart: SheetChart | undefined, lines: LineChange): SheetChart | undefined {
	const range = chart && formulaAfterLines(`=${chart.range}`, lines).slice(1);
	return chart && range && areaOf(range) ? { ...chart, range } : undefined;
}

const between = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, at) => from + at);

/** Null where the cells hold no numbers to draw. A row without a number is left out. */
export function chartSeries(range: string, valueAt: CellGetter): ChartSeries | null {
	const area = areaOf(range);
	if (!area) return null;
	const { left, right, top, bottom } = area;
	const rows = between(top, bottom);
	const isAmount = (col: number, row: number) => typeof valueAt(col, row) === 'number';
	const named = left < right;
	const col = between(named ? left + 1 : left, right).find((candidate) => rows.some((row) => isAmount(candidate, row)));
	if (col === undefined) return null;
	const title = valueAt(col, top);
	const points = rows
		.filter((row) => isAmount(col, row))
		.slice(0, MOST_CHART_POINTS)
		.map((row) => ({
			name: String((named ? valueAt(left, row) : null) ?? row + 1),
			value: Number(valueAt(col, row)),
		}));
	return { title: typeof title === 'string' ? title : '', points };
}
