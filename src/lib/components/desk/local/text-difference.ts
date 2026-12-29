export interface LinePart {
	text: string;
	marked: boolean;
}

export interface ShownLine {
	number: number;
	parts: readonly LinePart[];
}

export type DifferenceRow =
	| { kind: 'same' | 'changed'; left: ShownLine | null; right: ShownLine | null }
	/** Equal lines that are not worth showing. */
	| { kind: 'skipped' };

export interface TextDifferences {
	rows: readonly DifferenceRow[];
	/** There are more differences than are in `rows`. */
	cut: boolean;
}

const LINES_AROUND = 2;
const MAX_ROWS = 400;
/** Beyond this many comparisons the lines between the first and the last difference are paired in order. */
const MAX_COMPARISONS = 4_000_000;

const linesOf = (text: string) => text.split(/\r\n?|\n/);

/** For each line of `a` the line of `b` it stays with, by the longest run of lines that both have in this order. */
function pairedLines(a: readonly string[], b: readonly string[]): (number | null)[] {
	const width = b.length + 1;
	const longest = new Uint32Array((a.length + 1) * width);
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			longest[i * width + j] =
				a[i] === b[j]
					? longest[(i + 1) * width + j + 1] + 1
					: Math.max(longest[(i + 1) * width + j], longest[i * width + j + 1]);
	const pairs: (number | null)[] = [];
	let j = 0;
	for (let i = 0; i < a.length; i++) {
		while (j < b.length && a[i] !== b[j] && longest[i * width + j + 1] >= longest[(i + 1) * width + j]) j++;
		pairs.push(j < b.length && a[i] === b[j] ? j++ : null);
	}
	return pairs;
}

const commonLength = (a: readonly string[], b: readonly string[], fromEnd: boolean, limit: number) => {
	let length = 0;
	while (length < limit && (fromEnd ? a.at(-1 - length) === b.at(-1 - length) : a[length] === b[length])) length++;
	return length;
};

/** Marks what is between the common beginning and the common end of two lines. Counts whole characters. */
function markedParts(line: string, other: string): LinePart[] {
	const [a, b] = [[...line], [...other]];
	const start = commonLength(a, b, false, Math.min(a.length, b.length));
	const end = commonLength(a, b, true, Math.min(a.length, b.length) - start);
	return [
		{ text: a.slice(0, start).join(''), marked: false },
		{ text: a.slice(start, a.length - end).join(''), marked: true },
		{ text: a.slice(a.length - end).join(''), marked: false },
	].filter(({ text }) => text !== '');
}

/** Two texts line by line, with the parts marked that only one of them has. */
export function textDifferences(left: string, right: string): TextDifferences {
	const [a, b] = [linesOf(left), linesOf(right)];
	const start = commonLength(a, b, false, Math.min(a.length, b.length));
	const end = commonLength(a, b, true, Math.min(a.length, b.length) - start);
	const [middleA, middleB] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
	const pairs =
		middleA.length * middleB.length <= MAX_COMPARISONS ? pairedLines(middleA, middleB) : middleA.map(() => null);

	const rows: DifferenceRow[] = [];
	let cut = false;
	const add = (row: DifferenceRow) => {
		if (rows.length < MAX_ROWS) rows.push(row);
		else cut ||= row.kind === 'changed';
	};
	const same = (i: number, j: number) => {
		const parts = [{ text: a[i], marked: false }];
		add({ kind: 'same', left: { number: i + 1, parts }, right: { number: j + 1, parts } });
	};
	const changed = (fromA: number, toA: number, fromB: number, toB: number) => {
		for (let at = 0; at < Math.max(toA - fromA, toB - fromB); at++) {
			const i = fromA + at < toA ? fromA + at : null;
			const j = fromB + at < toB ? fromB + at : null;
			const line = (lines: string[], own: number | null, other: string) =>
				own === null ? null : { number: own + 1, parts: markedParts(lines[own], other) };
			add({
				kind: 'changed',
				left: line(a, i, j === null ? '' : b[j]),
				right: line(b, j, i === null ? '' : a[i]),
			});
		}
	};

	let [i, j] = [0, 0];
	const equalRuns = [
		{ i: 0, j: 0, length: start },
		...pairs.flatMap((pair, at) => (pair === null ? [] : [{ i: start + at, j: start + pair, length: 1 }])),
		{ i: a.length - end, j: b.length - end, length: end },
	].reduce<{ i: number; j: number; length: number }[]>((runs, run) => {
		const last = runs.at(-1);
		if (last && last.i + last.length === run.i && last.j + last.length === run.j) last.length += run.length;
		else runs.push({ ...run });
		return runs;
	}, []);
	for (const run of equalRuns) {
		changed(i, run.i, j, run.j);
		[i, j] = [run.i + run.length, run.j + run.length];
		const before = run.i === 0 && run.j === 0 ? 0 : LINES_AROUND;
		const after = i === a.length && j === b.length ? 0 : LINES_AROUND;
		for (let at = 0; at < run.length; at++) {
			if (at < before || at >= run.length - after) same(run.i + at, run.j + at);
			else if (at === before) add({ kind: 'skipped' });
		}
	}
	return rows.some(({ kind }) => kind === 'changed') ? { rows, cut } : { rows: [], cut: false };
}
