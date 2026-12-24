export function hasValue(value: number | null | undefined): value is number {
	return Number.isFinite(value);
}

export function valueExtent(rows: Array<Array<number | null>>): [min: number, max: number] {
	let min = Infinity;
	let max = -Infinity;
	for (const value of rows.flat()) {
		if (!hasValue(value)) continue;
		if (value < min) min = value;
		if (value > max) max = value;
	}
	return [min, max];
}
