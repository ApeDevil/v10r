import { movedLine } from './formula-references.ts';
import type { ColumnWidths, LineChange } from './grid-document.ts';

export const NARROWEST_COLUMN = 40;
export const WIDEST_COLUMN = 600;

export function withWidth(widths: ColumnWidths, col: number, width: number | undefined): ColumnWidths {
	const { [col]: _, ...others } = widths;
	return width === undefined ? others : { ...others, [col]: width };
}

/** Each width stays with its column when columns are added or removed. */
export function widthsAfterLines(widths: ColumnWidths, change: LineChange): ColumnWidths {
	if (change.axis === 'row') return widths;
	return Object.fromEntries(
		Object.entries(widths).flatMap(([col, width]) => {
			const to = movedLine(Number(col), change);
			return to === null ? [] : [[to, width]];
		}),
	);
}
