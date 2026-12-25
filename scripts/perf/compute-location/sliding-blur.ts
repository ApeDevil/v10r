/** The same picture as `boxBlur` in #lib/wasm/filters.ts, from running sums: the work per pixel does not grow with the radius. */
export function* slidingBlurInBands(
	source: Uint8ClampedArray,
	target: Uint8ClampedArray,
	width: number,
	height: number,
	radius: number,
	rowsPerBand = height,
): Generator<void, void, void> {
	const stride = width * 4;
	const taps = (2 * radius + 1) ** 2;
	const columns = new Int32Array(stride);
	const rowStart = (y: number) => Math.min(Math.max(y, 0), height - 1) * stride;

	for (let dy = -radius; dy <= radius; dy++) {
		const row = rowStart(dy);
		for (let i = 0; i < stride; i++) columns[i] += source[row + i];
	}
	for (let y = 0; y < height; y++) {
		if (y > 0 && y % rowsPerBand === 0) yield;
		blurRow(columns, target, y * stride, width, radius, taps);
		moveDown(columns, source, rowStart(y + radius + 1), rowStart(y - radius));
	}
}

function moveDown(columns: Int32Array, source: Uint8ClampedArray, entering: number, leaving: number): void {
	for (let i = 0; i < columns.length; i++) columns[i] += source[entering + i] - source[leaving + i];
}

function blurRow(
	columns: Int32Array,
	target: Uint8ClampedArray,
	start: number,
	width: number,
	radius: number,
	taps: number,
): void {
	const last = (width - 1) * 4;
	let red = 0;
	let green = 0;
	let blue = 0;
	let alpha = 0;
	for (let dx = -radius; dx <= radius; dx++) {
		const at = Math.min(Math.max(dx * 4, 0), last);
		red += columns[at];
		green += columns[at + 1];
		blue += columns[at + 2];
		alpha += columns[at + 3];
	}
	for (let x = 0; x < width; x++) {
		const out = start + x * 4;
		target[out] = (red / taps) | 0;
		target[out + 1] = (green / taps) | 0;
		target[out + 2] = (blue / taps) | 0;
		target[out + 3] = (alpha / taps) | 0;
		const entering = Math.min((x + radius + 1) * 4, last);
		const leaving = Math.max((x - radius) * 4, 0);
		red += columns[entering] - columns[leaving];
		green += columns[entering + 1] - columns[leaving + 1];
		blue += columns[entering + 2] - columns[leaving + 2];
		alpha += columns[entering + 3] - columns[leaving + 3];
	}
}

export function slidingBlur(
	source: Uint8ClampedArray,
	target: Uint8ClampedArray,
	width: number,
	height: number,
	radius: number,
): void {
	for (const _band of slidingBlurInBands(source, target, width, height, radius));
}
